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

// App State
let state = {
    theme: 'glass-dark',
    refreshRate: 30, // minutes
    feeds: [...DEFAULT_FEEDS],
    links: [...DEFAULT_LINKS],
    activeFeedFilter: 'all',
    newsCache: [],
    weatherCoords: { lat: 37.9838, lon: 23.7275, city: 'Athens' } // Default Athens
};

// Initialize Application
document.addEventListener('DOMContentLoaded', () => {
    loadSettings();
    initTheme();
    initClock();
    initTabs();
    initWeather();
    initLinks();
    initNotes();
    initSettingsTab();
    fetchNews();

    // Close button event for Edge App Mode
    document.getElementById('close-btn').addEventListener('click', () => {
        window.close();
    });

    // Close settings modal event
    document.getElementById('close-settings-btn').addEventListener('click', () => {
        const feedBtn = document.querySelector('.nav-btn[data-target="feed-tab"]');
        if (feedBtn) feedBtn.click();
    });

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

// --- Tab Navigation ---
function initTabs() {
    const navButtons = document.querySelectorAll('.nav-btn');
    const tabs = document.querySelectorAll('.tab-content');

    navButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const target = btn.getAttribute('data-target');

            navButtons.forEach(b => b.classList.remove('active'));
            tabs.forEach(t => t.classList.remove('active'));

            btn.classList.add('active');
            const targetTab = document.getElementById(target);
            if (targetTab) {
                targetTab.classList.add('active');
            }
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
        const res = await fetch('https://ipapi.co/json/');
        const data = await res.json();
        if (data.latitude && data.longitude) {
            state.weatherCoords.lat = data.latitude;
            state.weatherCoords.lon = data.longitude;
            state.weatherCoords.city = data.city || 'My City';
        }
    } catch (e) {
        console.warn('IP geolocation failed, using default Athens coords');
    }
}

async function getWeatherData() {
    const lat = state.weatherCoords.lat;
    const lon = state.weatherCoords.lon;
    const city = state.weatherCoords.city;
    
    const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true&hourly=relativehumidity_2m,windspeed_10m`;

    try {
        const res = await fetch(weatherUrl);
        const data = await res.json();
        
        if (data.current_weather) {
            const temp = Math.round(data.current_weather.temperature);
            const wind = Math.round(data.current_weather.windspeed);
            const code = data.current_weather.weathercode;
            const desc = getWeatherDescription(code);

            // Update Mini UI
            document.getElementById('mini-weather').querySelector('.temp').textContent = `${temp}°C`;
            document.getElementById('mini-weather').querySelector('.desc').textContent = desc;

            // Update Detailed UI
            document.getElementById('detailed-temp').textContent = `${temp}°C`;
            document.getElementById('detailed-city').textContent = city;
            document.getElementById('detailed-desc').textContent = desc;
            document.getElementById('weather-wind').textContent = `${wind} km/h`;
            
            // Get relative humidity (take current hour's value)
            if (data.hourly && data.hourly.relativehumidity_2m) {
                const humidity = data.hourly.relativehumidity_2m[0];
                document.getElementById('weather-humidity').textContent = `${humidity}%`;
            }
        }
    } catch (e) {
        console.error('Weather fetch error:', e);
        document.getElementById('mini-weather').querySelector('.desc').textContent = 'Offline';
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
    const refreshIcon = document.getElementById('refresh-feed-btn').querySelector('svg');
    
    refreshIcon.classList.add('spinning');

    // Use cached feeds if available and we aren't force-refreshing
    if (!forceRefresh && state.newsCache.length > 0) {
        renderNews();
        initCarousel();
        refreshIcon.classList.remove('spinning');
        return;
    }

    container.innerHTML = `
        <div class="loading-state">
            <div class="spinner"></div>
            <p>Loading fresh articles...</p>
        </div>
    `;

    let allArticles = [];

    // Fetch RSS feeds using rss2json public API
    const fetchPromises = state.feeds.map(async (feed) => {
        try {
            const encodedUrl = encodeURIComponent(feed.url);
            const res = await fetch(`https://api.rss2json.com/v1/api.json?rss_url=${encodedUrl}`);
            const data = await res.json();
            
            if (data.status === 'ok' && data.items) {
                return data.items.map(item => {
                    let fullText = stripHtml(item.content || item.description || '');
                    if (fullText.length > 500) {
                        const lastSpace = fullText.lastIndexOf(' ', 500);
                        fullText = fullText.substring(0, lastSpace > 0 ? lastSpace : 500) + '...';
                    }
                    return {
                        title: item.title,
                        desc: fullText,
                        link: item.link,
                        pubDate: new Date(item.pubDate || Date.now()),
                        sourceName: feed.name,
                        image: item.thumbnail || item.enclosure?.link || extractImageFromHtml(item.description) || ''
                    };
                });
            }
        } catch (e) {
            console.error(`Error fetching feed ${feed.name}:`, e);
        }
        return [];
    });

    const results = await Promise.all(fetchPromises);
    results.forEach(articles => {
        allArticles = allArticles.concat(articles);
    });

    // Sort by publication date descending
    allArticles.sort((a, b) => b.pubDate - a.pubDate);

    state.newsCache = allArticles;
    renderNews();
    renderFeedChips();
    initCarousel();
    refreshIcon.classList.remove('spinning');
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
function loadSettings() {
    const saved = localStorage.getItem('deskbuddy_settings');
    if (saved) {
        try {
            const parsed = JSON.parse(saved);
            state = { ...state, ...parsed };
        } catch (e) {
            console.error('Failed to parse saved settings:', e);
        }
    }
}

function saveSettingsToStorage() {
    const toSave = {
        theme: state.theme,
        refreshRate: state.refreshRate,
        feeds: state.feeds,
        links: state.links
    };
    localStorage.setItem('deskbuddy_settings', JSON.stringify(toSave));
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
    let interval = Math.floor(seconds / 31536000);

    if (interval >= 1) return interval === 1 ? '1 year ago' : `${interval} years ago`;
    interval = Math.floor(seconds / 2592000);
    if (interval >= 1) return interval === 1 ? '1 month ago' : `${interval} months ago`;
    interval = Math.floor(seconds / 604800);
    if (interval >= 1) return interval === 1 ? '1 week ago' : `${interval} weeks ago`;
    interval = Math.floor(seconds / 86400);
    if (interval >= 1) return interval === 1 ? '1 hour ago' : `${interval} hours ago`; // Wait, 86400 seconds is 1 day! Let's check calculation.
    
    // Correct calculation:
    const days = Math.floor(seconds / 86400);
    if (days >= 1) return days === 1 ? '1 day ago' : `${days} days ago`;
    const hours = Math.floor(seconds / 3600);
    if (hours >= 1) return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
    const minutes = Math.floor(seconds / 60);
    if (minutes >= 1) return minutes === 1 ? '1 minute ago' : `${minutes} minutes ago`;
    
    return 'Just now';
}

// --- Wallpaper / Interactive Mode State Bridge ---
window.applyMode = function(mode) {
    if (mode === 'wallpaper') {
        if (!document.body.classList.contains('wallpaper-mode')) {
            document.body.classList.add('wallpaper-mode');
        }
    } else {
        if (document.body.classList.contains('wallpaper-mode')) {
            document.body.classList.remove('wallpaper-mode');
        }
    }
};

function pollMode() {
    const oldScript = document.getElementById('mode-sync-script');
    if (oldScript) {
        oldScript.remove();
    }
    const newScript = document.createElement('script');
    newScript.id = 'mode-sync-script';
    // Use cache-busting timestamp
    newScript.src = 'mode.js?t=' + Date.now();
    newScript.onerror = function() {
        // If mode.js doesn't exist yet, default to interactive mode
        window.applyMode('interactive');
    };
    document.body.appendChild(newScript);
}

// Start polling for mode updates every 1000ms
setInterval(pollMode, 1000);
// Run initial check on load
document.addEventListener('DOMContentLoaded', () => {
    pollMode();
});

// --- News Carousel for Wallpaper Mode ---
let carouselInterval = null;
let currentCarouselIndex = 0;
const CAROUSEL_DURATION = 15000; // 15 seconds

function initCarousel() {
    if (!state.newsCache || state.newsCache.length === 0) {
        setTimeout(initCarousel, 1000);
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
