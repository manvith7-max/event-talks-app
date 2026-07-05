// State Management
let allUpdates = [];
let filteredUpdates = [];
let selectedUpdateForTweet = null;
let currentActiveType = 'all';

// Constants
const CHAR_LIMIT = 280;
const CIRCLE_CIRCUMFERENCE = 2 * Math.PI * 10; // r = 10, approx 62.83

// DOM Elements
const timelineEvents = document.getElementById('timeline-events');
const timelineContainer = document.getElementById('timeline-container');
const loadingState = document.getElementById('loading-state');
const emptyState = document.getElementById('empty-state');
const emptyTitle = document.getElementById('empty-title');
const emptyDesc = document.getElementById('empty-desc');
const emptyActionBtn = document.getElementById('empty-action-btn');

const refreshBtn = document.getElementById('refresh-btn');
const refreshIcon = document.getElementById('refresh-icon');

const searchInput = document.getElementById('search-input');
const clearSearchBtn = document.getElementById('clear-search');

const filterChips = document.querySelectorAll('.filter-chip');

// Stats Elements
const statTotal = document.getElementById('stat-total');
const statFeatures = document.getElementById('stat-features');
const statChanges = document.getElementById('stat-changes');
const statAnnouncements = document.getElementById('stat-announcements');

// Composer Modal Elements
const composerModal = document.getElementById('composer-modal');
const closeModalBtn = document.getElementById('close-modal');
const cancelTweetBtn = document.getElementById('cancel-tweet');
const publishTweetBtn = document.getElementById('publish-tweet-btn');
const tweetTextarea = document.getElementById('tweet-text');
const charCounter = document.getElementById('char-counter');
const progressCircle = document.querySelector('.progress-ring__circle');
const previewText = document.getElementById('preview-text');
const templateChips = document.querySelectorAll('.template-chip');

// Init application
document.addEventListener('DOMContentLoaded', () => {
    fetchReleases(false);
    setupEventListeners();
    initProgressRing();
});

// Fetch Data
async function fetchReleases(forceRefresh = false) {
    showLoading(true);
    try {
        const url = `/api/releases${forceRefresh ? '?refresh=true' : ''}`;
        const response = await fetch(url);
        const data = await response.json();

        if (data.status === 'success' || data.status === 'warning') {
            allUpdates = data.updates;
            updateStats();
            applyFiltersAndSearch();
        } else {
            showError("Failed to fetch releases", data.message || "An unexpected error occurred.");
        }
    } catch (error) {
        showError("Server Connection Error", "Could not connect to the Flask backend. Please make sure the server is running.");
    } finally {
        showLoading(false);
    }
}

// Event Listeners Setup
function setupEventListeners() {
    // Refresh action
    refreshBtn.addEventListener('click', () => {
        fetchReleases(true);
    });

    // Search inputs
    searchInput.addEventListener('input', () => {
        toggleClearSearchButton();
        applyFiltersAndSearch();
    });

    clearSearchBtn.addEventListener('click', () => {
        searchInput.value = '';
        toggleClearSearchButton();
        applyFiltersAndSearch();
    });

    // Filters
    filterChips.forEach(chip => {
        chip.addEventListener('click', () => {
            filterChips.forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            currentActiveType = chip.getAttribute('data-type');
            applyFiltersAndSearch();
        });
    });

    // Reset filters action (from empty state)
    emptyActionBtn.addEventListener('click', resetFilters);

    // Modal close controls
    closeModalBtn.addEventListener('click', hideTweetComposer);
    cancelTweetBtn.addEventListener('click', hideTweetComposer);
    composerModal.addEventListener('click', (e) => {
        if (e.target === composerModal) hideTweetComposer();
    });

    // Tweet input triggers
    tweetTextarea.addEventListener('input', handleTweetTextChange);

    // Tweet templates selector
    templateChips.forEach(chip => {
        chip.addEventListener('click', () => {
            templateChips.forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            const templateId = chip.getAttribute('data-template-id');
            applyTweetTemplate(templateId);
        });
    });
}

// Show/Hide States
function showLoading(isLoading) {
    if (isLoading) {
        loadingState.style.display = 'flex';
        timelineContainer.style.display = 'none';
        emptyState.style.display = 'none';
        refreshBtn.disabled = true;
        refreshIcon.classList.add('fa-spin');
    } else {
        loadingState.style.display = 'none';
        refreshBtn.disabled = false;
        refreshIcon.classList.remove('fa-spin');
    }
}

function showError(title, message) {
    timelineContainer.style.display = 'none';
    emptyState.style.display = 'flex';
    emptyTitle.textContent = title;
    emptyDesc.textContent = message;
    emptyActionBtn.textContent = "Retry Connection";
}

function toggleClearSearchButton() {
    if (searchInput.value.length > 0) {
        clearSearchBtn.style.display = 'block';
    } else {
        clearSearchBtn.style.display = 'none';
    }
}

function resetFilters() {
    searchInput.value = '';
    toggleClearSearchButton();
    filterChips.forEach(c => c.classList.remove('active'));
    document.querySelector('[data-type="all"]').classList.add('active');
    currentActiveType = 'all';
    
    // If it was a server error retry, otherwise just filter
    if (emptyTitle.textContent === "Server Connection Error" || emptyTitle.textContent === "Failed to fetch releases") {
        fetchReleases(false);
    } else {
        applyFiltersAndSearch();
    }
}

// Statistics update
function updateStats() {
    statTotal.textContent = allUpdates.length;
    statFeatures.textContent = allUpdates.filter(u => u.type === 'Feature').length;
    statChanges.textContent = allUpdates.filter(u => u.type === 'Change').length;
    
    // Summing both Announcement and general notes
    const announcements = allUpdates.filter(u => u.type === 'Announcement').length;
    statAnnouncements.textContent = announcements;
}

// Filter and Search Processor
function applyFiltersAndSearch() {
    const searchQuery = searchInput.value.toLowerCase().trim();

    filteredUpdates = allUpdates.filter(update => {
        // 1. Type Match
        let matchesType = true;
        if (currentActiveType !== 'all') {
            if (currentActiveType === 'Issue') {
                // Group Issue & Breaking updates together
                matchesType = (update.type === 'Issue' || update.type === 'Breaking');
            } else {
                matchesType = (update.type === currentActiveType);
            }
        }

        // 2. Search Text Match (search in content or date/type)
        let matchesSearch = true;
        if (searchQuery) {
            const rawText = (update.content + ' ' + update.date + ' ' + update.type).toLowerCase();
            matchesSearch = rawText.includes(searchQuery);
        }

        return matchesType && matchesSearch;
    });

    renderTimeline();
}

// Render Timeline Content
function renderTimeline() {
    timelineEvents.innerHTML = '';

    if (filteredUpdates.length === 0) {
        timelineContainer.style.display = 'none';
        emptyState.style.display = 'flex';
        emptyTitle.textContent = "No updates match filters";
        emptyDesc.textContent = "Try searching for a different keyword or updating your category filters.";
        emptyActionBtn.textContent = "Clear Filters";
        return;
    }

    emptyState.style.display = 'none';
    timelineContainer.style.display = 'block';

    filteredUpdates.forEach(update => {
        const eventEl = document.createElement('div');
        eventEl.className = 'timeline-event';
        
        // Match specific types to lowercase classes for badges
        const typeClass = (update.type || 'General').toLowerCase();
        
        // Build marker markup
        const markerClass = `timeline-marker ${typeClass}`;
        
        // Icons depending on update category
        let categoryIcon = 'fa-solid fa-asterisk';
        if (update.type === 'Feature') categoryIcon = 'fa-solid fa-star';
        else if (update.type === 'Change') categoryIcon = 'fa-solid fa-gear';
        else if (update.type === 'Announcement') categoryIcon = 'fa-solid fa-bullhorn';
        else if (update.type === 'Issue' || update.type === 'Breaking') categoryIcon = 'fa-solid fa-triangle-exclamation';

        eventEl.innerHTML = `
            <div class="${markerClass}" title="${update.type}"></div>
            <div class="timeline-card" data-id="${update.id}">
                <div class="card-header">
                    <div class="badge-wrapper">
                        <span class="type-badge ${typeClass}">
                            <i class="${categoryIcon}"></i> ${update.type}
                        </span>
                    </div>
                    <div class="date-label">
                        <i class="fa-regular fa-calendar-days"></i> ${update.date}
                    </div>
                </div>
                <div class="card-content">
                    ${update.content}
                </div>
                <div class="card-footer">
                    <button class="btn-card-action tweet-btn">
                        <i class="fa-brands fa-x-twitter"></i> Tweet Update
                    </button>
                </div>
            </div>
        `;

        // Handle Tweet click
        const tweetBtn = eventEl.querySelector('.tweet-btn');
        tweetBtn.addEventListener('click', () => {
            openTweetComposer(update);
        });

        timelineEvents.appendChild(eventEl);
    });
}

// Progress Ring logic
function initProgressRing() {
    progressCircle.style.strokeDasharray = `${CIRCLE_CIRCUMFERENCE} ${CIRCLE_CIRCUMFERENCE}`;
    progressCircle.style.strokeDashoffset = CIRCLE_CIRCUMFERENCE;
}

function setProgress(percent) {
    const offset = CIRCLE_CIRCUMFERENCE - (percent / 100) * CIRCLE_CIRCUMFERENCE;
    progressCircle.style.strokeDashoffset = offset;
    
    // Change progress colors based on limits
    if (percent >= 100) {
        progressCircle.style.stroke = 'var(--color-issue)'; // Red limit
    } else if (percent >= 85) {
        progressCircle.style.stroke = 'var(--color-change)'; // Yellow warning
    } else {
        progressCircle.style.stroke = 'var(--accent-violet)'; // Violet okay
    }
}

// Open Composer
function openTweetComposer(update) {
    selectedUpdateForTweet = update;
    composerModal.classList.add('active');

    // Reset template selectors to Short template
    templateChips.forEach(c => c.classList.remove('active'));
    document.getElementById('tpl-short').classList.add('active');

    // Set preview metadata card title
    document.querySelector('.card-title').textContent = `${update.type} - BigQuery Release Notes`;

    // Apply default short template
    applyTweetTemplate('short');
    
    // Lock background scroll
    document.body.style.overflow = 'hidden';
}

function hideTweetComposer() {
    composerModal.classList.remove('active');
    document.body.style.overflow = '';
}

// Format clean text from content tags (removing HTML tags, normalizing spacing)
function getCleanText(htmlContent) {
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = htmlContent;
    
    // Replace hyperlinks with link text + URL format or just keep text
    const links = tempDiv.querySelectorAll('a');
    links.forEach(link => {
        // If external link, keep it as text or format it. Let's keep it as text to prevent clutter.
        link.replaceWith(link.textContent);
    });

    // Code tags formatting
    const codes = tempDiv.querySelectorAll('code');
    codes.forEach(code => {
        code.replaceWith(`\`${code.textContent}\``);
    });

    let text = tempDiv.textContent || tempDiv.innerText || "";
    // Clean up excessive whitespace
    text = text.replace(/\s+/g, ' ').trim();
    return text;
}

// Apply Selected template
function applyTweetTemplate(templateId) {
    if (!selectedUpdateForTweet) return;

    const date = selectedUpdateForTweet.date;
    const type = selectedUpdateForTweet.type;
    const link = selectedUpdateForTweet.link || 'https://cloud.google.com/bigquery/docs/release-notes';
    const cleanContent = getCleanText(selectedUpdateForTweet.content);

    let tweetText = '';
    
    // Cap description inside the tweet text depending on templates
    let maxDescLen = 140; 

    switch (templateId) {
        case 'short':
            // Format: "BigQuery [Type] ([Date]): [Snippet]... Details: [Link] #BigQuery #GCP"
            const prefixShort = `BigQuery ${type} (${date}): `;
            const suffixShort = `\n\nDetails: ${link} #BigQuery #GCP`;
            const allowedDescLenShort = CHAR_LIMIT - prefixShort.length - suffixShort.length - 5;
            
            let descShort = cleanContent;
            if (descShort.length > allowedDescLenShort) {
                descShort = descShort.substring(0, allowedDescLenShort - 3) + '...';
            }
            tweetText = `${prefixShort}${descShort}${suffixShort}`;
            break;
            
        case 'detailed':
            // Format: "New Google Cloud BigQuery release note:\nType: [Type]\nDate: [Date]\n\n[Snippet]\n\nRead more: [Link]"
            const prefixDet = `Google Cloud BigQuery Update:\n📅 ${date} | 🏷️ ${type}\n\n`;
            const suffixDet = `\n\n🔗 ${link}`;
            const allowedDescLenDet = CHAR_LIMIT - prefixDet.length - suffixDet.length - 5;
            
            let descDet = cleanContent;
            if (descDet.length > allowedDescLenDet) {
                descDet = descDet.substring(0, allowedDescLenDet - 3) + '...';
            }
            tweetText = `${prefixDet}${descDet}${suffixDet}`;
            break;
            
        case 'quote':
            // Format: ""[Snippet]..." - BigQuery Release Note ([Date]) [Link]"
            const suffixQuote = `\n\n- BigQuery Release Note (${date}) ${link}`;
            const allowedDescLenQuote = CHAR_LIMIT - suffixQuote.length - 7; // quotes addition
            
            let descQuote = cleanContent;
            if (descQuote.length > allowedDescLenQuote) {
                descQuote = descQuote.substring(0, allowedDescLenQuote - 3) + '...';
            }
            tweetText = `"${descQuote}"${suffixQuote}`;
            break;
    }

    tweetTextarea.value = tweetText;
    updateTweetStatsAndPreview(tweetText);
}

// Tweet input events processor
function handleTweetTextChange() {
    updateTweetStatsAndPreview(tweetTextarea.value);
}

function updateTweetStatsAndPreview(text) {
    const textLength = text.length;
    const remaining = CHAR_LIMIT - textLength;
    
    charCounter.textContent = remaining;
    
    // Circular progress update
    const percent = Math.min((textLength / CHAR_LIMIT) * 100, 100);
    setProgress(percent);

    // Styling counter text
    if (remaining < 0) {
        charCounter.className = 'danger';
        publishTweetBtn.classList.add('disabled');
        publishTweetBtn.style.pointerEvents = 'none';
        publishTweetBtn.style.opacity = '0.5';
    } else if (remaining <= 25) {
        charCounter.className = 'warning';
        publishTweetBtn.classList.remove('disabled');
        publishTweetBtn.style.pointerEvents = 'auto';
        publishTweetBtn.style.opacity = '1';
    } else {
        charCounter.className = '';
        publishTweetBtn.classList.remove('disabled');
        publishTweetBtn.style.pointerEvents = 'auto';
        publishTweetBtn.style.opacity = '1';
    }

    // Update Mock Twitter Card Body
    previewText.textContent = text || "Type something to draft your tweet...";
    
    // Set X Publish Link
    const encodedText = encodeURIComponent(text);
    publishTweetBtn.href = `https://x.com/intent/post?text=${encodedText}`;
}
