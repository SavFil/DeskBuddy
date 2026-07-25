// Logging & Diagnostics Subsystem
const DeskLogger = {
    logs: [],
    maxLogs: 200,
    
    init() {
        this.loadLogs();
        this.setupGlobalHandlers();
        this.info('DeskLogger initialized in DeskBuddy application.');
    },

    loadLogs() {
        try {
            const saved = localStorage.getItem('deskbuddy_logs');
            if (saved) {
                this.logs = JSON.parse(saved);
            }
        } catch (e) {
            this.logs = [];
        }
    },

    saveLogs() {
        try {
            localStorage.setItem('deskbuddy_logs', JSON.stringify(this.logs.slice(-this.maxLogs)));
        } catch (e) {}
    },

    log(level, message, details = null) {
        const time = new Date().toISOString().replace('T', ' ').substring(0, 19);
        const logObj = { time, level, message, details };
        
        if (level === 'ERROR') console.error(`[${time}]`, message, details || '');
        else if (level === 'WARN') console.warn(`[${time}]`, message, details || '');
        else console.log(`[${time}]`, message, details || '');

        this.logs.push(logObj);
        if (this.logs.length > this.maxLogs) {
            this.logs.shift();
        }
        this.saveLogs();

        const detailString = details ? ` - Details: ${typeof details === 'object' ? JSON.stringify(details) : details}` : '';
        const logLine = `[${level}] ${message}${detailString}`;

        try {
            if (window.chrome && window.chrome.webview) {
                window.chrome.webview.postMessage(logLine);
            }
        } catch (e) {}

        if (typeof renderLogsInUI === 'function') {
            renderLogsInUI();
        }
    },

    info(msg, details = null) { this.log('INFO', msg, details); },
    warn(msg, details = null) { this.log('WARN', msg, details); },
    error(msg, details = null) { this.log('ERROR', msg, details); },
    debug(msg, details = null) { this.log('DEBUG', msg, details); },

    clear() {
        this.logs = [];
        localStorage.removeItem('deskbuddy_logs');
        if (typeof renderLogsInUI === 'function') {
            renderLogsInUI();
        }
    },

    setupGlobalHandlers() {
        window.onerror = (msg, url, lineNo, columnNo, error) => {
            const detail = `${msg} at ${url}:${lineNo}:${columnNo}` + (error && error.stack ? `\nStack: ${error.stack}` : '');
            this.error('Uncaught Runtime Error', detail);
            return false;
        };

        window.onunhandledrejection = (event) => {
            const reason = event.reason ? (event.reason.stack || event.reason.toString()) : 'Unknown Rejection';
            this.error('Unhandled Promise Rejection', reason);
        };
    }
};

DeskLogger.init();

// Default configuration settings
const DEFAULT_FEEDS = [
    { name: 'TechCrunch', url: 'https://techcrunch.com/feed/' },
    { name: 'BBC News', url: 'https://feeds.bbci.co.uk/news/world/rss.xml' },
    { name: 'Hacker News', url: 'https://news.ycombinator.com/rss' }
];

const DEFAULT_LINKS = [
    { name: 'Google', url: 'https://www.google.com' },
    { name: 'YouTube', url: 'https://www.youtube.com' },
    { name: 'Reddit', url: 'https://www.reddit.com' },
    { name: 'GitHub', url: 'https://github.com' },
    { name: 'Gmail', url: 'https://mail.google.com' },
    { name: 'Wikipedia', url: 'https://wikipedia.org' }
];

const FALLBACK_ARTICLES = [
    {
        title: 'Welcome to DeskBuddy',
        desc: 'Checking for news... Please wait or add valid RSS feeds in settings.',
        link: '#',
        pubDate: new Date(),
        sourceName: 'System',
        image: 'https://images.unsplash.com/photo-1504711434969-e33886168f5c?auto=format&fit=crop&w=1200&q=80'
    }
];

// App State
let state = {
    theme: 'glass-dark',
    refreshRate: 30, // minutes
    feeds: [...DEFAULT_FEEDS],
    links: [...DEFAULT_LINKS],
    activeFeedFilter: 'all',
    newsCache: [],
    weatherCoords: { lat: 37.9838, lon: 23.7275, city: 'Athens' }, // Default Athens
    wallpaperMode: false
};

window.appReadyState = { weather: false, news: false };
function checkAppReady(system) {
    if (system) window.appReadyState[system] = true;
    if (window.appReadyState.weather && window.appReadyState.news) {
        const loader = document.getElementById('loading-overlay');
        if (loader) {
            loader.style.opacity = '0';
            setTimeout(() => loader.style.display = 'none', 500);
        }
    }
}

// Initialize Application
document.addEventListener('DOMContentLoaded', () => {
    DeskLogger.info('DOM Content Loaded. Initializing app...');
    initClock();
    initTabs();
    initWeather();
    initLinks();
    loadSettings();

    // Window Controls
    const backgroundBtn = document.getElementById('background-btn');
    if (backgroundBtn) {
        if (state.wallpaperMode) backgroundBtn.classList.add('active');
        backgroundBtn.addEventListener('click', () => {
            state.wallpaperMode = !state.wallpaperMode;
            if (state.wallpaperMode) backgroundBtn.classList.add('active');
            else backgroundBtn.classList.remove('active');
            saveSettingsToStorage();
            try {
                if (window.chrome && window.chrome.webview) {
                    window.chrome.webview.postMessage('TOGGLE_WALLPAPER:' + state.wallpaperMode);
                }
            } catch (e) {}
        });
    }

    const closeBtn = document.getElementById('close-btn');
    if (closeBtn) {
        closeBtn.addEventListener('click', () => {
            DeskLogger.info('Close button clicked. Exiting app completely.');
            try {
                if (window.chrome && window.chrome.webview) {
                    window.chrome.webview.postMessage('EXIT_APP');
                }
            } catch (e) {}
        });
    }

    const minimizeBtn = document.getElementById('minimize-btn');
    if (minimizeBtn) {
        minimizeBtn.addEventListener('click', () => {
            try {
                if (window.chrome && window.chrome.webview) {
                    window.chrome.webview.postMessage('MINIMIZE_APP');
                }
            } catch (e) {}
        });
    }

    const titleBar = document.getElementById('title-bar');
    if (titleBar) {
        titleBar.addEventListener('mousedown', (e) => {
            if (e.target.tagName !== 'BUTTON' && !e.target.closest('button')) {
                try {
                    if (window.chrome && window.chrome.webview) {
                        window.chrome.webview.postMessage('DRAG_WINDOW');
                    }
                } catch (e) {}
            }
        });
    }

    // Refresh feed button
    document.getElementById('refresh-feed-btn').addEventListener('click', () => {
        fetchNews(true);
    });

    // Modal Events
    const addLinkBtn = document.getElementById('add-link-btn');
    const addLinkModal = document.getElementById('add-link-modal');
    const closeModalBtn = document.getElementById('close-modal-btn');
    const modalSaveLinkBtn = document.getElementById('modal-save-link-btn');

    addLinkBtn.addEventListener('click', () => {
        addLinkModal.classList.add('show');
    });

    closeModalBtn.addEventListener('click', () => {
        addLinkModal.classList.remove('show');
    });

    modalSaveLinkBtn.addEventListener('click', () => {
        const name = document.getElementById('modal-link-name').value.trim();
        let url = document.getElementById('modal-link-url').value.trim();

        if (name && url) {
            if (!/^https?:\/\//i.test(url)) {
                url = 'https://' + url;
            }
            state.links.push({ name, url });
            saveSettingsToStorage();
            renderLinks();
            renderLinksSettings();
            addLinkModal.classList.remove('show');
            document.getElementById('modal-link-name').value = '';
            document.getElementById('modal-link-url').value = '';
        }
    });

    // Auto-refresh interval
    if (state.refreshRate > 0) {
        setInterval(() => {
            fetchNews(true);
        }, state.refreshRate * 60 * 1000);
    }
});

// Mode switching
window.currentMode = 'wallpaper';
window.applyMode = function(mode) {
    window.currentMode = mode;
    if (mode === 'wallpaper') {
        document.body.classList.add('wallpaper-mode');
        // Restart animation if needed when becoming visible
        const progressFill = document.getElementById('carousel-global-progress');
        if (progressFill && progressFill.classList.contains('animating')) {
            progressFill.classList.remove('animating');
            progressFill.offsetWidth; // Force reflow
            progressFill.classList.add('animating');
        }
    } else {
        document.body.classList.remove('wallpaper-mode');
    }
};

// --- Tab Navigation ---
function initTabs() {
    const navButtons = document.querySelectorAll('.nav-btn');
    const tabs = document.querySelectorAll('.tab-content');

    navButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const target = btn.getAttribute('data-target');

            navButtons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            tabs.forEach(t => {
                if (t.id === target) t.classList.add('active');
                else t.classList.remove('active');
            });
        });
    });
}

// --- Live Clock & Date ---
function initClock() {
    const clockEl = document.getElementById('clock');
    const dateEl = document.getElementById('date');

    function updateTime() {
        const now = new Date();
        
        // Time
        let hours = now.getHours();
        const minutes = String(now.getMinutes()).padStart(2, '0');
        const ampm = hours >= 12 ? 'PM' : 'AM';
        hours = hours % 12;
        hours = hours ? hours : 12; // 12 instead of 0
        clockEl.textContent = `${hours}:${minutes} ${ampm}`;

        // Date
        const options = { weekday: 'long', month: 'short', day: 'numeric' };
        dateEl.textContent = now.toLocaleDateString('en-US', options);
    }

    updateTime();
    setInterval(updateTime, 1000);
}

// --- Geolocation & Weather ---
function initWeather() {
    // Geolocation API calls are bypassed to prevent browser permission prompts.
    // IP-based geolocation is used directly as a reliable background solution.
    fetchIPLocation().then(getWeatherData).catch(getWeatherData);
}

async function fetchIPLocation() {
    try {
        DeskLogger.info('Fetching location via IP...');
        const res = await fetch('https://ipapi.co/json/');
        const data = await res.json();
        if (data.latitude && data.longitude) {
            state.weatherCoords.lat = data.latitude;
            state.weatherCoords.lon = data.longitude;
            state.weatherCoords.city = data.city || 'My City';
            DeskLogger.info(`IP Geolocation successful: ${state.weatherCoords.city} (${state.weatherCoords.lat}, ${state.weatherCoords.lon})`);
        }
    } catch (e) {
        DeskLogger.warn('IP geolocation failed, using default Athens coordinates.', e.message);
    }
}

async function getWeatherData() {
    const lat = state.weatherCoords.lat;
    const lon = state.weatherCoords.lon;
    const city = state.weatherCoords.city;
    
    const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true&hourly=relativehumidity_2m,windspeed_10m`;

    try {
        DeskLogger.info(`Fetching weather forecast for ${city}...`);
        const res = await fetch(weatherUrl);
        const data = await res.json();
        
        if (data.current_weather) {
            const temp = Math.round(data.current_weather.temperature);
            const wind = Math.round(data.current_weather.windspeed);
            const code = data.current_weather.weathercode;
            const desc = getWeatherDescription(code);

            // Update Mini UI
            document.getElementById('mini-weather').querySelector('.temp').textContent = `${temp}\u00B0C`;
            document.getElementById('mini-weather').querySelector('.desc').textContent = desc;

            // Update Detailed UI
            document.getElementById('detailed-temp').textContent = `${temp}\u00B0C`;
            document.getElementById('detailed-city').textContent = city;
            document.getElementById('detailed-desc').textContent = desc;
            document.getElementById('weather-wind').textContent = `${wind} km/h`;
            
            // Get relative humidity (take current hour's value)
            if (data.hourly && data.hourly.relativehumidity_2m) {
                const humidity = data.hourly.relativehumidity_2m[0];
                document.getElementById('weather-humidity').textContent = `${humidity}%`;
            }
            // Update DeskLogger
            DeskLogger.info(`Weather updated: ${temp}\u00B0C, ${desc}`);
            try {
                if (window.chrome && window.chrome.webview) {
                    window.chrome.webview.postMessage(`WEATHER_UPDATE:${city}: ${temp}\u00B0C`);
                }
            } catch (e) {}
        } else {
            DeskLogger.warn('Weather API returned empty current_weather field.', data);
        }
        checkAppReady('weather');
    } catch (e) {
        DeskLogger.error('Weather fetch error:', e.message);
        document.getElementById('mini-weather').querySelector('.desc').textContent = 'Offline';
        checkAppReady('weather');
    }
}

function getWeatherDescription(code) {
    const weatherCodes = {
        0: 'Clear sky',
        1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast',
        45: 'Fog', 48: 'Depositing rime fog',
        51: 'Light drizzle', 53: 'Moderate drizzle', 55: 'Dense drizzle',
        61: 'Slight rain', 63: 'Moderate rain', 65: 'Heavy rain',
        71: 'Slight snow fall', 73: 'Moderate snow fall', 75: 'Heavy snow fall',
        77: 'Snow grains',
        80: 'Slight rain showers', 81: 'Moderate rain showers', 82: 'Violent rain showers',
        85: 'Slight snow showers', 86: 'Heavy snow showers',
        95: 'Thunderstorm', 96: 'Thunderstorm with slight hail', 99: 'Thunderstorm with heavy hail'
    };
    return weatherCodes[code] || 'Sunny';
}

// --- Quick Links System ---
function initLinks() {
    renderLinks();
}

function renderLinks() {
    const container = document.getElementById('quick-links-container');
    container.innerHTML = '';

    state.links.forEach((link, idx) => {
        const linkEl = document.createElement('a');
        linkEl.href = link.url;
        linkEl.target = '_blank';
        linkEl.className = 'link-item';

        // Get initials for icon fallback
        const initials = link.name ? link.name.substring(0, 2).toUpperCase() : 'W';

        linkEl.innerHTML = `
            <button class="delete-link-btn" data-index="${idx}" title="Delete shortcut">×</button>
            <div class="link-icon-container">${initials}</div>
            <div class="link-title" title="${link.name}">${link.name}</div>
        `;

        // Prevent navigation when deleting
        linkEl.querySelector('.delete-link-btn').addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            deleteLink(idx);
        });

        container.appendChild(linkEl);
    });
}

function deleteLink(idx) {
    state.links.splice(idx, 1);
    saveSettingsToStorage();
    renderLinks();
    renderLinksSettings();
}

// --- Notes / Scratchpad ---
function initNotes() {
    const notesArea = document.getElementById('notes-area');
    const notesStatus = document.getElementById('notes-status');
    
    // Load note
    notesArea.value = localStorage.getItem('deskbuddy_notes') || '';

    let saveTimeout;
    notesArea.addEventListener('input', () => {
        notesStatus.textContent = 'Saving...';
        clearTimeout(saveTimeout);
        saveTimeout = setTimeout(() => {
            localStorage.setItem('deskbuddy_notes', notesArea.value);
            notesStatus.textContent = 'Saved automatically';
        }, 8000); // Autosave after typing stops for 800ms
    });
}

// --- RSS Feed Fetching & Parsing ---
async function fetchNews(forceRefresh = false) {
    const container = document.getElementById('news-feed-container');
    const refreshBtn = document.getElementById('refresh-feed-btn');
    const refreshIcon = refreshBtn ? refreshBtn.querySelector('svg') : null;
    
    if (refreshIcon) refreshIcon.classList.add('spinning');
    DeskLogger.info(`Starting news feed fetch (forceRefresh=${forceRefresh}, feedsCount=${state.feeds.length})...`);

    // Use cached feeds if available and we aren't force-refreshing
    if (!forceRefresh && state.newsCache && state.newsCache.length > 0) {
        DeskLogger.info('Using cached news articles.', { count: state.newsCache.length });
        renderNews();
        renderFeedChips();
        initCarousel();
        if (refreshIcon) refreshIcon.classList.remove('spinning');
        const loader = document.getElementById('loading-overlay');
        if (loader) {
            loader.style.opacity = '0';
            setTimeout(() => loader.style.display = 'none', 500);
        }
        return;
    }

    if (container) {
        container.innerHTML = `
            <div class="loading-state">
                <div class="spinner"></div>
                <p>Loading fresh articles...</p>
            </div>
        `;
    }

    let allArticles = [];

    try {
        const fetchPromises = state.feeds.map(async (feed) => {
            try {
                DeskLogger.info(`Fetching RSS feed for source '${feed.name}'...`);
                const encodedUrl = encodeURIComponent(feed.url);
                const res = await fetch(`https://api.rss2json.com/v1/api.json?rss_url=${encodedUrl}`);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const data = await res.json();
                
                if (data.status === 'ok' && Array.isArray(data.items)) {
                    DeskLogger.info(`Successfully fetched ${data.items.length} articles from '${feed.name}'.`);
                    return data.items.map(item => {
                        let fullText = stripHtml(item.content || item.description || '');
                        if (fullText.length > 500) {
                            const lastSpace = fullText.lastIndexOf(' ', 500);
                            fullText = fullText.substring(0, lastSpace > 0 ? lastSpace : 500) + '...';
                        }
                        const rawDate = item.pubDate ? new Date(item.pubDate) : new Date();
                        const validDate = isNaN(rawDate.getTime()) ? new Date() : rawDate;
                        
                        return {
                            title: item.title || 'Untitled Article',
                            desc: fullText || 'No description available.',
                            link: item.link || '#',
                            pubDate: validDate,
                            sourceName: feed.name || 'News',
                            image: item.thumbnail || item.enclosure?.link || extractImageFromHtml(item.description) || ''
                        };
                    });
                } else {
                    DeskLogger.warn(`RSS feed '${feed.name}' returned status: ${data.status || 'unknown'}`, data.message || '');
                }
            } catch (e) {
                DeskLogger.error(`Error fetching RSS feed '${feed.name}' (${feed.url}):`, e.message);
            }
            return [];
        });

        const results = await Promise.all(fetchPromises);
        results.forEach(articles => {
            if (Array.isArray(articles)) {
                allArticles = allArticles.concat(articles);
            }
        });

        // Filter out any invalid items
        allArticles = allArticles.filter(item => item && item.pubDate);
        allArticles.sort((a, b) => b.pubDate.getTime() - a.pubDate.getTime());
    } catch (err) {
        DeskLogger.error("Failed to process news feeds:", err.message);
    }

    // Fallback if no articles retrieved
    if (allArticles.length === 0) {
        DeskLogger.warn("No articles returned from live feeds; loading fallbacks.");
        allArticles = [...FALLBACK_ARTICLES];
    }

    state.newsCache = allArticles;
    DeskLogger.info(`News fetch completed. Total articles loaded: ${allArticles.length}`);
    renderNews();
    renderFeedChips();
    initCarousel();
    if (refreshIcon) refreshIcon.classList.remove('spinning');
    checkAppReady('news');
}

function renderNews() {
    const container = document.getElementById('news-feed-container');
    container.innerHTML = '';

    const filter = state.activeFeedFilter;
    const filteredArticles = filter === 'all' 
        ? state.newsCache 
        : state.newsCache.filter(a => a.sourceName.toLowerCase() === filter.toLowerCase());

    if (filteredArticles.length === 0) {
        container.innerHTML = `
            <div style="text-align: center; padding: 40px; color: var(--text-secondary);">
                <p>No stories found. Try adding more feeds or refreshing.</p>
            </div>
        `;
        return;
    }

    // Render up to 25 articles
    filteredArticles.slice(0, 25).forEach(article => {
        const card = document.createElement('div');
        card.className = 'news-card';
        card.addEventListener('click', () => {
            window.open(article.link, '_blank');
        });

        // Time difference calculator
        const timeAgo = getTimeAgo(article.pubDate);

        // Include image if present
        let imageHtml = '';
        if (article.image) {
            imageHtml = `<img src="${article.image}" class="news-card-image" alt="Article image" onerror="this.style.display='none'">`;
        }

        card.innerHTML = `
            ${imageHtml}
            <div class="news-card-content">
                <span class="news-source">${article.sourceName}</span>
                <h4 class="news-title">${article.title}</h4>
                <p class="news-desc">${article.desc}</p>
                <span class="news-meta">${timeAgo}</span>
            </div>
        `;

        container.appendChild(card);
    });
}

function renderFeedChips() {
    const container = document.getElementById('feed-source-filters');
    container.innerHTML = '';

    // "All" Chip
    const allChip = document.createElement('button');
    allChip.className = `filter-chip ${state.activeFeedFilter === 'all' ? 'active' : ''}`;
    allChip.textContent = 'All Sources';
    allChip.dataset.feed = 'all';
    allChip.addEventListener('click', () => selectFeedFilter('all'));
    container.appendChild(allChip);

    // Dynamic publisher chips
    state.feeds.forEach(feed => {
        const chip = document.createElement('button');
        chip.className = `filter-chip ${state.activeFeedFilter.toLowerCase() === feed.name.toLowerCase() ? 'active' : ''}`;
        chip.textContent = feed.name;
        chip.dataset.feed = feed.name;
        chip.addEventListener('click', () => selectFeedFilter(feed.name));
        container.appendChild(chip);
    });
}

function selectFeedFilter(filter) {
    state.activeFeedFilter = filter;
    
    // Highlight active chip
    const chips = document.querySelectorAll('.filter-chip');
    chips.forEach(c => {
        if (c.dataset.feed.toLowerCase() === filter.toLowerCase()) {
            c.classList.add('active');
        } else {
            c.classList.remove('active');
        }
    });

    renderNews();
}

// --- Settings Page Management ---
function initSettingsTab() {
    // Theme Select
    const themeSelect = document.getElementById('theme-select');
    themeSelect.value = state.theme;
    themeSelect.addEventListener('change', (e) => {
        state.theme = e.target.value;
        applyTheme(state.theme);
        saveSettingsToStorage();
    });

    // Refresh Rate
    const refreshSelect = document.getElementById('refresh-rate-select');
    refreshSelect.value = state.refreshRate;
    refreshSelect.addEventListener('change', (e) => {
        state.refreshRate = parseInt(e.target.value);
        saveSettingsToStorage();
    });

    // Reset settings button
    document.getElementById('reset-settings-btn').addEventListener('click', () => {
        if (confirm('Are you sure you want to reset all feeds and shortcuts to defaults?')) {
            localStorage.clear();
            location.reload();
        }
    });

    // Add Feed Button
    document.getElementById('save-feed-btn').addEventListener('click', () => {
        const name = document.getElementById('feed-name-input').value.trim();
        const url = document.getElementById('feed-url-input').value.trim();

        if (name && url) {
            state.feeds.push({ name, url });
            saveSettingsToStorage();
            renderFeedSettings();
            fetchNews(true);
            document.getElementById('feed-name-input').value = '';
            document.getElementById('feed-url-input').value = '';
        }
    });

    // Add Link Shortcut Button (Settings)
    document.getElementById('save-link-btn').addEventListener('click', () => {
        const name = document.getElementById('link-name-input').value.trim();
        let url = document.getElementById('link-url-input').value.trim();

        if (name && url) {
            if (!/^https?:\/\//i.test(url)) {
                url = 'https://' + url;
            }
            state.links.push({ name, url });
            saveSettingsToStorage();
            renderLinks();
            renderLinksSettings();
            document.getElementById('link-name-input').value = '';
            document.getElementById('link-url-input').value = '';
        }
    });

    renderFeedSettings();
    renderLinksSettings();

    // Log console control buttons
    const refreshLogsBtn = document.getElementById('refresh-logs-btn');
    if (refreshLogsBtn) {
        refreshLogsBtn.addEventListener('click', () => {
            renderLogsInUI();
        });
    }

    const clearLogsBtn = document.getElementById('clear-logs-btn');
    if (clearLogsBtn) {
        clearLogsBtn.addEventListener('click', () => {
            if (confirm('Clear local log buffer?')) {
                DeskLogger.clear();
            }
        });
    }

    // Windows Startup Toggle
    const startupToggle = document.getElementById('startup-toggle');
    if (startupToggle) {
        startupToggle.addEventListener('change', (e) => {
            const enabled = e.target.checked;
            try {
                if (window.chrome && window.chrome.webview) {
                    window.chrome.webview.postMessage('SET_STARTUP:' + enabled);
                    DeskLogger.info(`Requested Windows startup status: ${enabled}`);
                }
            } catch (err) {
                DeskLogger.error('Failed to post SET_STARTUP message', err.message);
            }
        });
    }

    // RSS Auto-detect
    const detectBtn = document.getElementById('detect-feed-btn');
    const detectInput = document.getElementById('feed-detect-input');
    const detectStatus = document.getElementById('detect-status');
    const detectResultsList = document.getElementById('detect-results-list');

    if (detectBtn && detectInput) {
        detectBtn.addEventListener('click', () => {
            const rawUrl = detectInput.value.trim();
            if (!rawUrl) {
                alert('Please enter a website URL first.');
                return;
            }
            
            detectStatus.style.display = 'block';
            detectStatus.innerHTML = '<span style="color: var(--accent);">Scanning website for feeds...</span>';
            detectResultsList.style.display = 'none';
            detectResultsList.innerHTML = '';
            detectBtn.disabled = true;

            try {
                if (window.chrome && window.chrome.webview) {
                    window.chrome.webview.postMessage('DETECT_RSS_FEED:' + rawUrl);
                    DeskLogger.info(`Requested RSS feed auto-detection for: ${rawUrl}`);
                } else {
                    // Fallback mock check if outside WebView2
                    setTimeout(() => {
                        window.onRssFeedDetected([
                            { name: 'Mock Feed 1', url: 'https://example.com/rss' },
                            { name: 'Mock Feed 2', url: 'https://example.com/feed' }
                        ]);
                    }, 1500);
                }
            } catch (err) {
                detectBtn.disabled = false;
                detectStatus.innerHTML = '<span style="color: #ff3b30;">Scan failed: WebView2 error.</span>';
                DeskLogger.error('Failed to post DETECT_RSS_FEED message', err.message);
            }
        });
    }

    renderLogsInUI();
}

function renderFeedSettings() {
    const list = document.getElementById('feeds-settings-list');
    list.innerHTML = '';

    state.feeds.forEach((feed, idx) => {
        const item = document.createElement('li');
        item.className = 'settings-list-item';
        item.innerHTML = `
            <span title="${feed.url}"><strong>${feed.name}</strong> - ${feed.url}</span>
            <button class="danger-btn" style="padding: 4px 8px; font-size: 11px;">Remove</button>
        `;

        item.querySelector('button').addEventListener('click', () => {
            state.feeds.splice(idx, 1);
            saveSettingsToStorage();
            renderFeedSettings();
            fetchNews(true);
        });

        list.appendChild(item);
    });
}

function renderLinksSettings() {
    const list = document.getElementById('links-settings-list');
    list.innerHTML = '';

    state.links.forEach((link, idx) => {
        const item = document.createElement('li');
        item.className = 'settings-list-item';
        item.innerHTML = `
            <span title="${link.url}"><strong>${link.name}</strong> - ${link.url}</span>
            <button class="danger-btn" style="padding: 4px 8px; font-size: 11px;">Remove</button>
        `;

        item.querySelector('button').addEventListener('click', () => {
            deleteLink(idx);
        });

        list.appendChild(item);
    });
}

// --- Theme Application ---
function initTheme() {
    applyTheme(state.theme);
}

function applyTheme(themeName) {
    document.body.className = ''; // Reset body classes
    document.body.classList.add(themeName);
}

// --- Helper Functions ---
window.receiveSettings = function(parsed) {
    if (parsed) {
        state = { ...state, ...parsed };
    } else {
        // First boot or no file found. Save defaults to create the file.
        saveSettingsToStorage();
    }
    initTheme();
    initSettingsTab();
    
    // Fallback timer to hide loader if APIs hang
    setTimeout(() => {
        window.appReadyState.weather = true;
        window.appReadyState.news = true;
        checkAppReady();
    }, 10000);
    
    fetchNews();
};

function loadSettings() {
    try {
        if (window.chrome && window.chrome.webview) {
            window.chrome.webview.postMessage('LOAD_SETTINGS');
            return;
        }
    } catch (e) {}

    // Fallback if not running in WebView2
    const saved = localStorage.getItem('deskbuddy_settings');
    let parsed = null;
    if (saved) {
        try {
            parsed = JSON.parse(saved);
        } catch (e) {
            console.error('Failed to parse saved settings:', e);
        }
    }
    window.receiveSettings(parsed);
}

function saveSettingsToStorage() {
    const toSave = {
        theme: state.theme,
        refreshRate: state.refreshRate,
        feeds: state.feeds,
        links: state.links,
        wallpaperMode: state.wallpaperMode
    };
    const jsonStr = JSON.stringify(toSave);
    try {
        if (window.chrome && window.chrome.webview) {
            window.chrome.webview.postMessage('SAVE_SETTINGS:' + jsonStr);
        } else {
            localStorage.setItem('deskbuddy_settings', jsonStr);
        }
    } catch (e) {}
}

function stripHtml(html) {
    const tmp = document.createElement('DIV');
    tmp.innerHTML = html;
    let text = tmp.textContent || tmp.innerText || '';
    // Clean up spaces
    text = text.replace(/\s+/g, ' ').trim();
    return text;
}

function extractImageFromHtml(html) {
    if (!html) return null;
    const match = html.match(/<img[^>]+src="([^">]+)"/);
    return match ? match[1] : null;
}

function getTimeAgo(date) {
    const seconds = Math.floor((new Date() - date) / 1000);
    if (isNaN(seconds) || seconds < 0) return 'Just now';

    let interval = Math.floor(seconds / 31536000);
    if (interval >= 1) return interval === 1 ? '1 year ago' : `${interval} years ago`;
    
    interval = Math.floor(seconds / 2592000);
    if (interval >= 1) return interval === 1 ? '1 month ago' : `${interval} months ago`;
    
    interval = Math.floor(seconds / 604800);
    if (interval >= 1) return interval === 1 ? '1 week ago' : `${interval} weeks ago`;
    
    const days = Math.floor(seconds / 86400);
    if (days >= 1) return days === 1 ? '1 day ago' : `${days} days ago`;
    
    const hours = Math.floor(seconds / 3600);
    if (hours >= 1) return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
    
    const minutes = Math.floor(seconds / 60);
    if (minutes >= 1) return minutes === 1 ? '1 minute ago' : `${minutes} minutes ago`;
    
    return 'Just now';
}

function renderLogsInUI() {
    const container = document.getElementById('logs-console');
    if (!container) return;

    if (!DeskLogger.logs || DeskLogger.logs.length === 0) {
        container.innerHTML = '<div style="color: var(--text-secondary); padding: 12px; text-align: center; font-size: 13px;">No logs recorded yet.</div>';
        return;
    }

    container.innerHTML = '';
    // Display newest logs first
    DeskLogger.logs.slice().reverse().forEach(log => {
        const item = document.createElement('div');
        item.className = `log-entry log-${log.level.toLowerCase()}`;
        
        let detailHtml = '';
        if (log.details) {
            const detailStr = typeof log.details === 'object' ? JSON.stringify(log.details, null, 2) : log.details;
            detailHtml = `<pre class="log-detail">${detailStr}</pre>`;
        }

        item.innerHTML = `
            <div class="log-header">
                <span class="log-time">[${log.time}]</span>
                <span class="log-badge badge-${log.level.toLowerCase()}">${log.level}</span>
                <span class="log-msg">${log.message}</span>
            </div>
            ${detailHtml}
        `;
        container.appendChild(item);
    });
}



// Callback from C# backend with the system startup status
window.setStartupStatus = function(enabled) {
    const startupToggle = document.getElementById('startup-toggle');
    if (startupToggle) {
        startupToggle.checked = enabled;
        DeskLogger.info(`Synchronized startup toggle state to: ${enabled}`);
    }
};

// Callback from C# backend with the auto-detected feeds
window.onRssFeedDetected = function(results) {
    const detectBtn = document.getElementById('detect-feed-btn');
    const detectStatus = document.getElementById('detect-status');
    const detectResultsList = document.getElementById('detect-results-list');
    const detectInput = document.getElementById('feed-detect-input');

    if (detectBtn) detectBtn.disabled = false;

    if (!results || results.length === 0) {
        if (detectStatus) {
            detectStatus.innerHTML = '<span style="color: #ff3b30;">No RSS feeds found on this page.</span>';
        }
        return;
    }

    if (detectStatus) {
        detectStatus.innerHTML = `<span style="color: #34c759;">Found ${results.length} feed(s). Select to add:</span>`;
    }

    if (detectResultsList) {
        detectResultsList.innerHTML = '';
        detectResultsList.style.display = 'block';

        results.forEach((feed, idx) => {
            const item = document.createElement('li');
            item.className = 'settings-list-item';
            item.style.cursor = 'pointer';
            item.innerHTML = `
                <label style="display: flex; align-items: center; width: 100%; cursor: pointer;">
                    <input type="checkbox" id="feed-chk-${idx}" data-name="${feed.name}" data-url="${feed.url}" style="margin-right: 10px; cursor: pointer;">
                    <span title="${feed.url}" style="flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;"><strong>${feed.name}</strong></span>
                </label>
            `;
            detectResultsList.appendChild(item);
        });

        // Add a "Save Selected" button at the bottom
        const btnContainer = document.createElement('div');
        btnContainer.style.marginTop = '10px';
        btnContainer.style.textAlign = 'right';
        
        const saveBtn = document.createElement('button');
        saveBtn.className = 'primary-btn';
        saveBtn.textContent = 'Add Selected Feeds';
        saveBtn.addEventListener('click', () => {
            const checkboxes = detectResultsList.querySelectorAll('input[type="checkbox"]:checked');
            if (checkboxes.length === 0) {
                alert('Please select at least one feed.');
                return;
            }

            let addedCount = 0;
            checkboxes.forEach(chk => {
                state.feeds.push({ name: chk.dataset.name, url: chk.dataset.url });
                addedCount++;
            });

            saveSettingsToStorage();
            renderFeedSettings();
            fetchNews(true);
            
            detectStatus.innerHTML = `<span style="color: #34c759;">Successfully added ${addedCount} feed(s)!</span>`;
            detectResultsList.style.display = 'none';
            if (detectInput) detectInput.value = '';
        });

        btnContainer.appendChild(saveBtn);
        detectResultsList.appendChild(btnContainer);
    }
};

// Native WebView2 IPC Event Listener
if (window.chrome && window.chrome.webview) {
    window.chrome.webview.addEventListener('message', (event) => {
        if (event.data && typeof event.data === 'string') {
            if (event.data.startsWith('mode:')) {
                const targetMode = event.data.split(':')[1];
                window.applyMode(targetMode);
                DeskLogger.info(`Native WebView2 IPC mode switch: ${targetMode}`);
            }
        }
    });
}



// --- News Carousel for Wallpaper Mode ---
let carouselInterval = null;
let currentCarouselIndex = 0;
const CAROUSEL_DURATION = 15000; // 15 seconds

function initCarousel() {
    if (!state.newsCache || state.newsCache.length === 0) {
        return;
    }

    renderCarouselItem();
    
    if (carouselInterval) clearInterval(carouselInterval);
    
    carouselInterval = setInterval(() => {
        if (document.body.classList.contains('wallpaper-mode')) {
            currentCarouselIndex = (currentCarouselIndex + 1) % state.newsCache.length;
            renderCarouselItem();
        }
    }, CAROUSEL_DURATION);
}

function renderCarouselItem() {
    const slidesContainer = document.getElementById('carousel-slides-container');
    const progressFill = document.getElementById('carousel-global-progress');
    if (!slidesContainer || !state.newsCache[currentCarouselIndex]) return;

    const item = state.newsCache[currentCarouselIndex];
    const timeAgo = getTimeAgo(new Date(item.pubDate));
    const imageUrl = item.image || 'https://images.unsplash.com/photo-1504711434969-e33886168f5c?auto=format&fit=crop&w=1200&q=80';

    // 1. Create the new slide element
    const newSlide = document.createElement('div');
    newSlide.className = 'carousel-slide';
    newSlide.innerHTML = `
        <div class="fullscreen-carousel-bg" style="background-image: linear-gradient(to right, rgba(15, 15, 20, 0.25) 0%, rgba(15, 15, 20, 0.65) 45%, rgba(15, 15, 20, 0.95) 90%), url('${imageUrl}');">
            <div class="carousel-content-wrapper">
                <div class="carousel-meta-pill">
                    <span class="carousel-source">${item.sourceName}</span>
                    <span class="carousel-dot">•</span>
                    <span class="carousel-time">${timeAgo}</span>
                </div>
                <h1 class="carousel-title-large">${item.title}</h1>
                <p class="carousel-desc-large">${item.desc || 'No description available for this article.'}</p>
            </div>
        </div>
    `;

    // 2. Find and fade out the existing active slide
    const oldActiveSlide = slidesContainer.querySelector('.carousel-slide.active');
    if (oldActiveSlide) {
        oldActiveSlide.classList.remove('active');
        // Delete after fade transition completes (1.2 seconds)
        setTimeout(() => {
            oldActiveSlide.remove();
        }, 1300);
    }

    // 3. Append the new slide and fade it in
    slidesContainer.appendChild(newSlide);
    // Force browser reflow to ensure the transition runs
    newSlide.offsetWidth;
    newSlide.classList.add('active');

    // 4. Reset and restart the global progress bar
    if (progressFill) {
        progressFill.classList.remove('animating');
        progressFill.offsetWidth; // Force reflow
        progressFill.classList.add('animating');
    }
}
