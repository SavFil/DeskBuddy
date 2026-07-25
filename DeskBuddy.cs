using System;
using System.Drawing;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Reflection;
using System.Runtime.CompilerServices;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;
using System.Collections.Generic;

namespace DeskBuddyHost {
    public class DeskBuddyForm : Form {
        public WebView2 webView;
        private bool isWallpaper;
        
        public enum DWMWINDOWATTRIBUTE { DWMWA_WINDOW_CORNER_PREFERENCE = 33 }
        public enum DWM_WINDOW_CORNER_PREFERENCE { DWMWCP_DEFAULT = 0, DWMWCP_DONOTROUND = 1, DWMWCP_ROUND = 2, DWMWCP_ROUNDSMALL = 3 }
        [DllImport("dwmapi.dll")]
        public static extern int DwmSetWindowAttribute(IntPtr hwnd, DWMWINDOWATTRIBUTE attr, ref int attrValue, int attrSize);

        private void SetupCustomIcon() {
            try {
                this.Icon = System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            } catch (Exception) {}
        }

        public DeskBuddyForm(bool isWallpaper = false) {
            this.isWallpaper = isWallpaper;
            
            if (isWallpaper) {
                this.BackColor = Color.Magenta;
                this.TransparencyKey = Color.Magenta;
            } else {
                this.BackColor = Color.FromArgb(15, 15, 20);
            }
            
            this.FormBorderStyle = FormBorderStyle.None;
            this.ShowInTaskbar = !isWallpaper;
            this.StartPosition = FormStartPosition.Manual;
            this.Text = "DeskBuddy";
            SetupCustomIcon();
            
            webView = new WebView2();
            webView.Dock = DockStyle.Fill;
            webView.DefaultBackgroundColor = System.Drawing.Color.Transparent;
            this.Controls.Add(webView);
            
            InitWebView();
        }

        protected override void OnHandleCreated(EventArgs e) {
            base.OnHandleCreated(e);
            if (!isWallpaper) {
                int preference = (int)DWM_WINDOW_CORNER_PREFERENCE.DWMWCP_ROUND;
                DwmSetWindowAttribute(this.Handle, DWMWINDOWATTRIBUTE.DWMWA_WINDOW_CORNER_PREFERENCE, ref preference, sizeof(int));
            }
        }

        async void InitWebView() {
            if (isWallpaper) {
                // IMPORTANT: We MUST reparent the window to the desktop background layer
                // BEFORE initializing WebView2. WebView2's DirectComposition tree will break
                // and freeze rendering if the host window is reparented after initialization.
                Program.SetWallpaperMode(this.Handle);
                var bounds = Screen.PrimaryScreen.Bounds;
                Program.SetWindowPos(this.Handle, IntPtr.Zero, 0, 0, bounds.Width, bounds.Height, 0x0040 | 0x0004);
            }

            string appDir = AppDomain.CurrentDomain.BaseDirectory;
            string profileDir = Path.Combine(appDir, isWallpaper ? "WebView2Profile_Wallpaper" : "WebView2Profile");
            var env = await CoreWebView2Environment.CreateAsync(null, profileDir, null);
            await webView.EnsureCoreWebView2Async(env);
            
            webView.CoreWebView2.WebMessageReceived += (s, args) => {
                string msg = args.TryGetWebMessageAsString();
                if (!string.IsNullOrEmpty(msg)) {
                    Program.Log("[JS] " + msg);
                    if (msg.StartsWith("WEATHER_UPDATE:")) {
                        string weatherStr = msg.Substring(15).Trim();
                        int colon = weatherStr.IndexOf(':');
                        if (colon > 0) {
                            string tempPart = weatherStr.Substring(colon + 1).Trim();
                            string tempNum = tempPart.Replace("°C", "").Replace("C", "").Trim();
                            Program.SetWeatherIconText(tempNum, weatherStr);
                        }
                    } else if (msg == "EXIT_APP") {
                        Program.ExitApp();
                    } else if (msg.StartsWith("TOGGLE_WALLPAPER:")) {
                        bool enable = msg.Substring(17) == "true";
                        if (enable) Program.EnableWallpaper();
                        else Program.DisableWallpaper();
                    } else if (msg == "MINIMIZE_APP") {
                        this.WindowState = FormWindowState.Minimized;
                    } else if (msg == "DRAG_WINDOW") {
                        if (!isWallpaper) {
                            Program.ReleaseCapture();
                            Program.SendMessage(this.Handle, Program.WM_NCLBUTTONDOWN, Program.HT_CAPTION, 0);
                        }
                    } else if (msg == "LOAD_SETTINGS") {
                        Program.LoadSettings();
                    } else if (msg.StartsWith("SAVE_SETTINGS:")) {
                        Program.SaveSettings(msg.Substring(14));
                    } else if (msg.StartsWith("SET_STARTUP:")) {
                        Program.SetStartupStatus(msg.Substring(12) == "true");
                    } else if (msg.StartsWith("DETECT_RSS_FEED:")) {
                        Program.DetectRssFeeds(msg.Substring(16));
                    }
                }
            };
            
            webView.CoreWebView2.NavigationCompleted += (s, args) => {
                string mode = isWallpaper ? "wallpaper" : "interactive";
                webView.CoreWebView2.ExecuteScriptAsync("window.applyMode(\"" + mode + "\");");
                if (!isWallpaper) {
                    Program.SendStartupStatusToJs();
                }
            };

            webView.CoreWebView2.AddWebResourceRequestedFilter("http://deskbuddy.local/*", CoreWebView2WebResourceContext.All);
            webView.CoreWebView2.WebResourceRequested += (sender, args) => {
                if (args.Request.Uri.StartsWith("http://deskbuddy.local/index.html")) {
                    try {
                        System.IO.Stream stream = System.Reflection.Assembly.GetExecutingAssembly().GetManifestResourceStream("app_bundled.html");
                        if (stream != null) {
                            args.Response = env.CreateWebResourceResponse(stream, 200, "OK", "Content-Type: text/html");
                        }
                    } catch (Exception ex) {
                        Program.Log("Resource load error: " + ex.Message);
                    }
                }
            };

            string url = isWallpaper ? "http://deskbuddy.local/index.html?mode=wallpaper" : "http://deskbuddy.local/index.html";
            webView.Source = new Uri(url);
        }
    }

    static class Program {
        [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Auto)]
        public static extern IntPtr FindWindow(string lpClassName, string lpWindowName);

        [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Auto)]
        public static extern IntPtr FindWindowEx(IntPtr hwndParent, IntPtr hwndChildAfter, string lpszClass, string lpszWindow);

        [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern int GetWindowLong(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern IntPtr SetParent(IntPtr hWndChild, IntPtr hWndNewParent);

        [DllImport("user32.dll")]
        public static extern int SendMessage(IntPtr hWnd, int Msg, int wParam, int lParam);

        [DllImport("user32.dll")]
        public static extern bool ReleaseCapture();

        public const int WM_NCLBUTTONDOWN = 0xA1;
        public const int HT_CAPTION = 0x2;

        [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Auto)]
        public static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam, uint fuFlags, uint uTimeout, out IntPtr lpdwResult);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

        public delegate bool EnumWindowsProc(IntPtr hwnd, IntPtr lParam);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool DestroyIcon(IntPtr hIcon);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool PostMessage(IntPtr hWnd, uint Msg, int wParam, int lParam);

        [DllImport("user32.dll", CharSet = CharSet.Auto)]
        public static extern int SystemParametersInfo(int uAction, int uParam, string lpvParam, int fuWinIni);

        [DllImport("user32.dll", CharSet = CharSet.Auto)]
        public static extern int SystemParametersInfo(int uAction, int uParam, StringBuilder lpvParam, int fuWinIni);

        public const int SPI_GETDESKWALLPAPER = 0x0073;
        public const int SPI_SETDESKWALLPAPER = 0x0014;
        public const int SPIF_UPDATEINIFILE = 0x01;
        public const int SPIF_SENDWININICHANGE = 0x02;

        internal static NotifyIcon notifyIcon;
        static DeskBuddyForm wallpaperForm;
        static IntPtr currentHIcon = IntPtr.Zero;
        static HttpListener httpListener;
        static Mutex singleInstanceMutex;
        static DeskBuddyForm mainForm;

        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern IntPtr LoadLibrary(string lpFileName);

        [STAThread]
        static void Main() {
            AppDomain.CurrentDomain.AssemblyResolve += (sender, args) => {
                string name = new AssemblyName(args.Name).Name;
                if (name == "Microsoft.Web.WebView2.Core" || name == "Microsoft.Web.WebView2.WinForms") {
                    using (Stream stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(name + ".dll")) {
                        if (stream != null) {
                            byte[] data = new byte[stream.Length];
                            stream.Read(data, 0, data.Length);
                            return Assembly.Load(data);
                        }
                    }
                }
                return null;
            };

            LoadNativeLoader();
            
            // Enable TLS 1.2, TLS 1.1, and TLS 1.0 protocols for outgoing web requests
            try {
                ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072 | (SecurityProtocolType)768 | SecurityProtocolType.Tls;
            } catch {}

            RunApp();
        }

        static void LoadNativeLoader() {
            string appData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string deskBuddyDir = Path.Combine(appData, "DeskBuddyApp");
            Directory.CreateDirectory(deskBuddyDir);
            string loaderPath = Path.Combine(deskBuddyDir, "WebView2Loader.dll");

            if (!File.Exists(loaderPath)) {
                try {
                    using (Stream stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("WebView2Loader.dll")) {
                        if (stream != null) {
                            using (FileStream fs = new FileStream(loaderPath, FileMode.Create, FileAccess.Write)) {
                                stream.CopyTo(fs);
                            }
                        }
                    }
                } catch { }
            }

            if (File.Exists(loaderPath)) {
                LoadLibrary(loaderPath);
            }
        }

        [MethodImpl(MethodImplOptions.NoInlining)]
        static void RunApp() {
            bool createdNew;
            singleInstanceMutex = new Mutex(true, "Local\\DeskBuddyPortableApp2", out createdNew);
            if (!createdNew) {
                if (mainForm != null && !mainForm.IsDisposed) {
                    mainForm.Show();
                    mainForm.WindowState = FormWindowState.Normal;
                    mainForm.BringToFront();
                }
                return;
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            Log("DeskBuddy Portable EXE Started (Primary Instance).");
            StartHttpLogServer();

            InitTrayIcon();
            UpdateWeatherIcon();

            var timer = new System.Windows.Forms.Timer();
            timer.Interval = 15 * 60 * 1000;
            timer.Tick += (s, e) => UpdateWeatherIcon();
            timer.Start();

            mainForm = new DeskBuddyForm();
            mainForm.Load += (s, e) => {
                Log("DeskBuddyForm loaded. Setting interactive position.");
                var bounds = Screen.PrimaryScreen.Bounds;
                uint SWP_SHOWWINDOW = 0x0040;
                int width = 1200;
                int height = 800;
                int x = (bounds.Width - width) / 2;
                int y = (bounds.Height - height) / 2;
                SetWindowPos(mainForm.Handle, IntPtr.Zero, x, y, width, height, SWP_SHOWWINDOW);
                mainForm.ShowInTaskbar = true;
                
                string file = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "deskbuddy_settings.json");
                if (File.Exists(file)) {
                    try {
                        string json = File.ReadAllText(file);
                        if (json.Contains("\"wallpaperMode\":true") || json.Contains("\"wallpaperMode\": true")) {
                            EnableWallpaper();
                        }
                    } catch {}
                }
            };

            Application.Run(mainForm);
        }

        internal static void Log(string msg) {
            try {
                string logPath = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "agent_debug.log");
                string time = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
                File.AppendAllText(logPath, string.Format("[{0}] {1}\r\n", time, msg));
            } catch {}
        }

        static void StartHttpLogServer() {
            try {
                httpListener = new HttpListener();
                httpListener.Prefixes.Add("http://localhost:18823/log/");
                httpListener.Start();
                Log("Log HTTP server listening on http://localhost:18823/log/");

                Task.Run(() => {
                    while (httpListener != null && httpListener.IsListening) {
                        try {
                            var context = httpListener.GetContext();
                            var req = context.Request;
                            var res = context.Response;

                            res.Headers.Add("Access-Control-Allow-Origin", "*");
                            res.Headers.Add("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
                            res.Headers.Add("Access-Control-Allow-Headers", "Content-Type");

                            if (req.HttpMethod == "OPTIONS") {
                                res.StatusCode = 200;
                                res.Close();
                                continue;
                            }

                            if (req.HttpMethod == "POST") {
                                using (var reader = new StreamReader(req.InputStream, req.ContentEncoding)) {
                                    string body = reader.ReadToEnd();
                                    if (!string.IsNullOrEmpty(body)) {
                                        Log("[JS] " + body);
                                    }
                                }
                                byte[] buffer = Encoding.UTF8.GetBytes("OK");
                                res.ContentLength64 = buffer.Length;
                                res.OutputStream.Write(buffer, 0, buffer.Length);
                            } else if (req.HttpMethod == "GET") {
                                byte[] modeBuffer = Encoding.UTF8.GetBytes("dual");
                                res.ContentLength64 = modeBuffer.Length;
                                res.OutputStream.Write(modeBuffer, 0, modeBuffer.Length);
                            }
                            res.Close();
                        } catch {
                            break;
                        }
                    }
                });
            } catch (Exception ex) {
                Log("Failed to start Log HTTP listener: " + ex.Message);
            }
        }

        static IntPtr GetWallpaperWorkerW() {
            Log("GetWallpaperWorkerW: Searching for Progman...");
            IntPtr progman = FindWindow("Progman", null);
            Log("GetWallpaperWorkerW: Progman HWND: " + progman);
            IntPtr result = IntPtr.Zero;
            Log("GetWallpaperWorkerW: Sending 0x052C to Progman...");
            SendMessageTimeout(progman, 0x052C, IntPtr.Zero, IntPtr.Zero, 0, 1000, out result);
            Log("GetWallpaperWorkerW: SendMessageTimeout result: " + result);

            IntPtr workerw = IntPtr.Zero;
            EnumWindows((hwnd, lParam) => {
                IntPtr shellDll = FindWindowEx(hwnd, IntPtr.Zero, "SHELLDLL_DefView", null);
                if (shellDll != IntPtr.Zero) {
                    Log("GetWallpaperWorkerW: Found SHELLDLL_DefView at HWND " + shellDll + " (Parent: " + hwnd + ")");
                    workerw = FindWindowEx(IntPtr.Zero, hwnd, "WorkerW", null);
                    Log("GetWallpaperWorkerW: Found target WorkerW at HWND " + workerw);
                }
                return true;
            }, IntPtr.Zero);

            if (workerw == IntPtr.Zero) {
                Log("GetWallpaperWorkerW: Target WorkerW not found, falling back to FindWindow...");
                workerw = FindWindow("WorkerW", null);
                Log("GetWallpaperWorkerW: Fallback WorkerW HWND: " + workerw);
            }
            return workerw;
        }

        // FindDeskBuddyWindow and RemoveWindowBorders removed

        internal static void SetWallpaperMode(IntPtr hwnd) {
            Log("SetWallpaperMode: Initiating for HWND " + hwnd);
            IntPtr workerw = GetWallpaperWorkerW();
            if (workerw != IntPtr.Zero) {
                Log("SetWallpaperMode: Setting parent of " + hwnd + " to WorkerW " + workerw);
                IntPtr prevParent = SetParent(hwnd, workerw);
                Log("SetWallpaperMode: SetParent returned " + prevParent);
            } else {
                Log("SetWallpaperMode: ERROR - WorkerW is null!");
            }

            int style = GetWindowLong(hwnd, -20);
            Log("SetWallpaperMode: Original EXSTYLE: " + style.ToString("X8"));
            style |= 0x20; // WS_EX_TRANSPARENT
            style |= 0x08000000; // WS_EX_NOACTIVATE
            style &= ~0x08; // Remove WS_EX_TOPMOST
            SetWindowLong(hwnd, -20, style);
            Log("SetWallpaperMode: New EXSTYLE applied: " + style.ToString("X8"));
        }

        internal static void EnableWallpaper() {
            if (wallpaperForm != null) return;
            Log("EnableWallpaper: Spawning wallpaper widget.");
            wallpaperForm = new DeskBuddyForm(true);
            wallpaperForm.Show();
        }

        internal static void DisableWallpaper() {
            if (wallpaperForm != null) {
                Log("DisableWallpaper: Detaching and closing wallpaper widget.");
                SetParent(wallpaperForm.Handle, IntPtr.Zero);
                wallpaperForm.Close();
                wallpaperForm.Dispose();
                wallpaperForm = null;
            }
            
            Log("DisableWallpaper: Refreshing desktop wallpaper.");
            StringBuilder currentWallpaper = new StringBuilder(260);
            SystemParametersInfo(SPI_GETDESKWALLPAPER, currentWallpaper.Capacity, currentWallpaper, 0);
            SystemParametersInfo(SPI_SETDESKWALLPAPER, 0, currentWallpaper.ToString(), SPIF_UPDATEINIFILE | SPIF_SENDWININICHANGE);
        }

        static void InitTrayIcon() {
            notifyIcon = new NotifyIcon();
            notifyIcon.Text = "DeskBuddy";
            notifyIcon.Visible = true;
            notifyIcon.Click += (s, e) => {
                var me = e as MouseEventArgs;
                if (me != null && me.Button == MouseButtons.Left) {
                    if (mainForm != null && !mainForm.IsDisposed) {
                        mainForm.Show();
                        mainForm.WindowState = FormWindowState.Normal;
                        mainForm.BringToFront();
                    }
                }
            };

            var contextMenu = new ContextMenuStrip();
            var openItem = new ToolStripMenuItem("Open DeskBuddy", null, (s, e) => {
                if (mainForm != null && !mainForm.IsDisposed) {
                    mainForm.Show();
                    mainForm.WindowState = FormWindowState.Normal;
                    mainForm.BringToFront();
                }
            });
            contextMenu.Items.Add(openItem);
            contextMenu.Items.Add("-");

            var refreshItem = new ToolStripMenuItem("Refresh Weather", null, (s, e) => UpdateWeatherIcon());
            contextMenu.Items.Add(refreshItem);
            contextMenu.Items.Add("-");

            var exitItem = new ToolStripMenuItem("Exit", null, (s, e) => ExitApp());
            contextMenu.Items.Add(exitItem);

            notifyIcon.ContextMenuStrip = contextMenu;
        }

        static void UpdateWeatherIcon() {
            string temp = "--";
            string desc = "Loading Weather...";
            string city = "Athens";

            try {
                using (var wc = new WebClient()) {
                    wc.Headers.Add("User-Agent", "DeskBuddyApp/1.0");
                    try {
                        string geoJson = wc.DownloadString("https://ipapi.co/json/");
                        if (geoJson.Contains("latitude") && geoJson.Contains("city")) {
                            int cityIdx = geoJson.IndexOf("\"city\": \"") + 9;
                            if (cityIdx > 8) {
                                int endIdx = geoJson.IndexOf("\"", cityIdx);
                                city = geoJson.Substring(cityIdx, endIdx - cityIdx);
                            }
                        }
                    } catch {}

                    string weatherUrl = "https://api.open-meteo.com/v1/forecast?latitude=37.9838&longitude=23.7275&current_weather=true";
                    string weatherJson = wc.DownloadString(weatherUrl);
                    int tempIdx = weatherJson.IndexOf("\"temperature\":") + 14;
                    if (tempIdx > 13) {
                        int endIdx = weatherJson.IndexOf(",", tempIdx);
                        string tVal = weatherJson.Substring(tempIdx, endIdx - tempIdx).Trim();
                        double dVal;
                        if (double.TryParse(tVal, out dVal)) {
                            temp = Math.Round(dVal).ToString();
                        }
                    }
                }
            } catch {}

            try {
                Bitmap bmp = new Bitmap(16, 16);
                using (Graphics g = Graphics.FromImage(bmp)) {
                    g.Clear(Color.Transparent);
                    using (Font font = new Font("Segoe UI", temp.Length > 2 ? 7.5f : 8.5f, FontStyle.Bold))
                    using (Brush brush = new SolidBrush(Color.White)) {
                        SizeF size = g.MeasureString(temp, font);
                        g.DrawString(temp, font, brush, (16 - size.Width) / 2, (16 - size.Height) / 2 + 1);
                    }
                }
                IntPtr hIcon = bmp.GetHicon();
                Icon icon = Icon.FromHandle(hIcon);

                IntPtr oldHIcon = currentHIcon;
                currentHIcon = hIcon;
                notifyIcon.Icon = icon;
                notifyIcon.Text = city + ": " + temp + "°C\nClick to toggle DeskBuddy";

                if (oldHIcon != IntPtr.Zero) DestroyIcon(oldHIcon);
            } catch {}
        }

        internal static void SetWeatherIconText(string tempStr, string fullText) {
            try {
                Bitmap bmp = new Bitmap(16, 16);
                using (Graphics g = Graphics.FromImage(bmp)) {
                    g.Clear(Color.Transparent);
                    using (Font font = new Font("Segoe UI", tempStr.Length > 2 ? 7.5f : 8.5f, FontStyle.Bold))
                    using (Brush brush = new SolidBrush(Color.White)) {
                        SizeF size = g.MeasureString(tempStr, font);
                        g.DrawString(tempStr, font, brush, (16 - size.Width) / 2, (16 - size.Height) / 2 + 1);
                    }
                }
                IntPtr hIcon = bmp.GetHicon();
                Icon icon = Icon.FromHandle(hIcon);

                IntPtr oldHIcon = currentHIcon;
                currentHIcon = hIcon;
                if (notifyIcon != null) {
                    notifyIcon.Icon = icon;
                    notifyIcon.Text = fullText.Length > 63 ? fullText.Substring(0, 63) : fullText;
                }

                if (oldHIcon != IntPtr.Zero) DestroyIcon(oldHIcon);
            } catch {}
        }

        internal static void ExitApp() {
            Log("Exiting DeskBuddy Portable App...");
            if (mainForm != null && !mainForm.IsDisposed) {
                mainForm.Invoke((MethodInvoker)delegate { mainForm.Close(); });
            }

            try { File.Delete(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "mode.js")); } catch {}
            if (notifyIcon != null) {
                notifyIcon.Visible = false;
                notifyIcon.Dispose();
            }
            if (currentHIcon != IntPtr.Zero) DestroyIcon(currentHIcon);
            if (httpListener != null) try { httpListener.Stop(); } catch {}

            Log("DeskBuddy Portable App terminated cleanly.");
            Application.Exit();
        }

        internal static void LoadSettings() {
            string file = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "deskbuddy_settings.json");
            if (File.Exists(file)) {
                try {
                    string json = File.ReadAllText(file);
                    if (mainForm != null && mainForm.webView != null) {
                        mainForm.webView.CoreWebView2.ExecuteScriptAsync("if(window.receiveSettings) { window.receiveSettings(" + json + "); }");
                    }
                } catch {
                    if (mainForm != null && mainForm.webView != null) {
                        mainForm.webView.CoreWebView2.ExecuteScriptAsync("if(window.receiveSettings) { window.receiveSettings(null); }");
                    }
                }
            } else {
                if (mainForm != null && mainForm.webView != null) {
                    mainForm.webView.CoreWebView2.ExecuteScriptAsync("if(window.receiveSettings) { window.receiveSettings(null); }");
                }
            }
        }

        internal static void SaveSettings(string json) {
            string file = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "deskbuddy_settings.json");
            try { File.WriteAllText(file, json); } catch {}
        }

        internal static void SendStartupStatusToJs() {
            bool isStartupEnabled = false;
            try {
                string runKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(runKey, false)) {
                    if (key != null) {
                        object val = key.GetValue("DeskBuddy");
                        if (val != null && val.ToString().Contains(Application.ExecutablePath)) {
                            isStartupEnabled = true;
                        }
                    }
                }
            } catch (Exception ex) {
                Log("Error reading startup status: " + ex.Message);
            }
            if (mainForm != null && mainForm.webView != null && mainForm.webView.CoreWebView2 != null) {
                mainForm.webView.CoreWebView2.ExecuteScriptAsync("if(window.setStartupStatus) { window.setStartupStatus(" + (isStartupEnabled ? "true" : "false") + "); }");
            }
        }

        internal static void SetStartupStatus(bool enable) {
            try {
                string runKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(runKey, true)) {
                    if (key != null) {
                        if (enable) {
                            key.SetValue("DeskBuddy", "\"" + Application.ExecutablePath + "\"");
                            Log("Startup registered: " + Application.ExecutablePath);
                        } else {
                            key.DeleteValue("DeskBuddy", false);
                            Log("Startup unregistered");
                        }
                    }
                }
            } catch (Exception ex) {
                Log("Error writing startup status: " + ex.Message);
            }
        }

        internal static void DetectRssFeeds(string targetUrl) {
            Task.Run(() => {
                string jsonResult = "[]";
                try {
                    ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12 | SecurityProtocolType.Tls11 | SecurityProtocolType.Tls;
                    string normalizedUrl = targetUrl.Trim();
                    if (!normalizedUrl.StartsWith("http://", StringComparison.OrdinalIgnoreCase) &&
                        !normalizedUrl.StartsWith("https://", StringComparison.OrdinalIgnoreCase)) {
                        normalizedUrl = "https://" + normalizedUrl;
                    }

                    Log("Detecting RSS feeds for: " + normalizedUrl);

                    var uniqueFeeds = new Dictionary<string, DetectedFeed>(StringComparer.OrdinalIgnoreCase);

                    string finalUrl;
                    string html = GetPageHtml(normalizedUrl, out finalUrl);
                    if (!string.IsNullOrEmpty(html)) {
                        var parsed = ParseFeedsFromHtml(html, finalUrl);
                        foreach (var f in parsed) {
                            if (!uniqueFeeds.ContainsKey(f.Url)) uniqueFeeds[f.Url] = f;
                        }

                        // Fallback to Feedly API if local HTML scrape yields too few feeds
                        if (uniqueFeeds.Count < 3) {
                            try {
                                var uri = new Uri(finalUrl);
                                string host = uri.Host;
                                if (host.StartsWith("www.", StringComparison.OrdinalIgnoreCase)) host = host.Substring(4);
                                SearchFeedlyApi(host, uniqueFeeds);
                            } catch {}
                        }

                        var sb = new StringBuilder();
                        sb.Append("[");
                        int count = 0;
                        foreach (var feed in uniqueFeeds.Values) {
                            sb.AppendFormat("{{\"name\":\"{0}\",\"url\":\"{1}\"}}", EscapeJson(feed.Title), EscapeJson(feed.Url));
                            if (count < uniqueFeeds.Count - 1) sb.Append(",");
                            count++;
                        }
                        sb.Append("]");
                        jsonResult = sb.ToString();
                    }
                } catch (Exception ex) {
                    Log("DetectRssFeeds exception: " + ex.Message);
                }

                if (mainForm != null && !mainForm.IsDisposed) {
                    mainForm.BeginInvoke((MethodInvoker)delegate {
                        if (mainForm.webView != null && mainForm.webView.CoreWebView2 != null) {
                            string script = "if (window.onRssFeedDetected) { window.onRssFeedDetected(" + jsonResult + "); }";
                            mainForm.webView.CoreWebView2.ExecuteScriptAsync(script);
                        }
                    });
                }
            });
        }

        private static void SearchFeedlyApi(string domain, Dictionary<string, DetectedFeed> uniqueFeeds) {
            try {
                // Extract base keyword for broader Feedly search (e.g. edition.cnn.com -> cnn)
                string keyword = domain;
                var match = Regex.Match(domain, @"([a-z0-9\-]+)\.[a-z]{2,4}(\.[a-z]{2})?$", RegexOptions.IgnoreCase);
                if (match.Success) {
                    keyword = match.Groups[1].Value;
                }

                Log("Querying Feedly API for keyword: " + keyword + " (Filter: " + domain + ")");
                string feedlyUrl = "https://cloud.feedly.com/v3/search/feeds?query=" + Uri.EscapeDataString(keyword) + "&count=30";
                var request = (HttpWebRequest)WebRequest.Create(feedlyUrl);
                request.Method = "GET";
                request.UserAgent = "Mozilla/5.0";
                request.Timeout = 10000;
                using (var response = (HttpWebResponse)request.GetResponse()) {
                    if (response.StatusCode == HttpStatusCode.OK) {
                        using (var reader = new StreamReader(response.GetResponseStream(), Encoding.UTF8)) {
                            string json = reader.ReadToEnd();
                            var objects = Regex.Matches(json, @"{[^{}]*""feedId""[^{}]*}");
                            foreach (Match obj in objects) {
                                string objJson = obj.Value;
                                var urlMatch = Regex.Match(objJson, @"""feedId""\s*:\s*""feed/([^""]+)""");
                                var titleMatch = Regex.Match(objJson, @"""title""\s*:\s*""([^""]+)""");
                                if (urlMatch.Success && titleMatch.Success) {
                                    string fUrl = urlMatch.Groups[1].Value;
                                    string title = Regex.Unescape(titleMatch.Groups[1].Value); // Decode JSON escapes
                                    // Ensure the feed actually belongs to the original domain
                                    if (fUrl.IndexOf(domain, StringComparison.OrdinalIgnoreCase) >= 0 || domain.IndexOf(keyword, StringComparison.OrdinalIgnoreCase) >= 0 && fUrl.IndexOf(keyword, StringComparison.OrdinalIgnoreCase) >= 0) {
                                        if (!uniqueFeeds.ContainsKey(fUrl)) {
                                            uniqueFeeds[fUrl] = new DetectedFeed { Title = title, Url = fUrl };
                                            Log("Feedly discovered: " + title + " -> " + fUrl);
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            } catch (Exception ex) {
                Log("SearchFeedlyApi error: " + ex.Message);
            }
        }

        private class DetectedFeed {
            public string Title { get; set; }
            public string Url { get; set; }
        }

        private static string GetPageHtml(string url, out string finalUrl) {
            finalUrl = url;
            try {
                var request = (HttpWebRequest)WebRequest.Create(url);
                request.UserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
                request.Timeout = 10000;
                request.AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate;
                using (var response = (HttpWebResponse)request.GetResponse()) {
                    finalUrl = response.ResponseUri.AbsoluteUri;
                    using (var reader = new StreamReader(response.GetResponseStream(), Encoding.UTF8)) {
                        return reader.ReadToEnd();
                    }
                }
            } catch (Exception ex) {
                Log("GetPageHtml error: " + ex.Message);
                return null;
            }
        }

        private static List<DetectedFeed> ParseFeedsFromHtml(string html, string baseUrl) {
            var list = new List<DetectedFeed>();
            var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            
            try {
                // 1. Standard auto-discovery
                var matches = Regex.Matches(html, @"<link\s+[^>]*>", RegexOptions.IgnoreCase);
                foreach (Match m in matches) {
                    string tag = m.Value;
                    string rel = GetAttributeValue(tag, "rel");
                    if (rel != null && rel.ToLower() == "alternate") {
                        string type = GetAttributeValue(tag, "type");
                        if (type != null && (type.Contains("rss") || type.Contains("atom") || type.Contains("xml") || type.Contains("json"))) {
                            string href = GetAttributeValue(tag, "href");
                            if (!string.IsNullOrEmpty(href)) {
                                string title = GetAttributeValue(tag, "title") ?? "Discovered Feed";
                                try {
                                    string absUrl = new Uri(new Uri(baseUrl), href).AbsoluteUri;
                                    if (seen.Add(absUrl)) {
                                        list.Add(new DetectedFeed { Title = title, Url = absUrl });
                                        Log("Discovered alternate feed: " + title + " -> " + absUrl);
                                    }
                                } catch {}
                            }
                        }
                    }
                }

                // 2. Body scraping for <a> tags
                var anchorMatches = Regex.Matches(html, @"<a\s+[^>]*href=[""']([^""']+)[""'][^>]*>(.*?)</a>", RegexOptions.IgnoreCase | RegexOptions.Singleline);
                int anchorTests = 0;
                foreach (Match m in anchorMatches) {
                    string href = m.Groups[1].Value;
                    string text = Regex.Replace(m.Groups[2].Value, "<.*?>", "").Trim();
                    
                    if (string.IsNullOrEmpty(text)) text = "RSS Link";
                    
                    string lowerHref = href.ToLower();
                    if (lowerHref.Contains("rss") || lowerHref.Contains("feed") || lowerHref.EndsWith(".xml")) {
                        try {
                            string absUrl = new Uri(new Uri(baseUrl), href).AbsoluteUri;
                            if (!seen.Contains(absUrl)) {
                                // Validate the feed to prevent junk
                                if (anchorTests++ < 15 && IsValidFeed(absUrl)) {
                                    seen.Add(absUrl);
                                    list.Add(new DetectedFeed { Title = text, Url = absUrl });
                                    Log("Discovered anchor feed: " + text + " -> " + absUrl);
                                }
                            }
                        } catch {}
                    }
                }

            } catch (Exception ex) {
                Log("ParseFeedsFromHtml error: " + ex.Message);
            }
            return list;
        }

        private static string GetAttributeValue(string tag, string attrName) {
            var match = Regex.Match(tag, attrName + @"\s*=\s*[""']([^""']+)[""']", RegexOptions.IgnoreCase);
            if (match.Success) return match.Groups[1].Value;
            match = Regex.Match(tag, attrName + @"\s*=\s*([^\s>]+)", RegexOptions.IgnoreCase);
            if (match.Success) return match.Groups[1].Value;
            return null;
        }

        private static bool IsValidFeed(string url) {
            try {
                var request = (HttpWebRequest)WebRequest.Create(url);
                request.Method = "GET";
                request.UserAgent = "Mozilla/5.0";
                request.Timeout = 3000;
                using (var response = (HttpWebResponse)request.GetResponse()) {
                    if (response.StatusCode == HttpStatusCode.OK) {
                        string contentType = response.ContentType.ToLower();
                        if (contentType.Contains("xml") || contentType.Contains("rss") || contentType.Contains("atom") || contentType.Contains("json")) {
                            return true;
                        }
                        using (var stream = response.GetResponseStream()) {
                            byte[] buffer = new byte[512];
                            int read = stream.Read(buffer, 0, buffer.Length);
                            string start = Encoding.UTF8.GetString(buffer, 0, read).TrimStart();
                            if (start.StartsWith("<?xml") || start.StartsWith("<rss") || start.StartsWith("<feed") || start.StartsWith("{")) {
                                return true;
                            }
                        }
                    }
                }
            } catch {}
            return false;
        }

        private static string EscapeJson(string s) {
            if (string.IsNullOrEmpty(s)) return "";
            return s.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\n", "\\n").Replace("\r", "\\r");
        }
    }
}
