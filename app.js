import { notesManager } from './notes.js';
import { EditorController } from './editor.js';
import { storage } from './storage.js';

// Global DOM Selectors
const DOM = {
    themeToggleBtn: document.getElementById('theme-toggle-btn'),
    sidebar: document.getElementById('sidebar'),
    mobileSidebarOpen: document.getElementById('mobile-sidebar-open'),
    mobileSidebarClose: document.getElementById('mobile-sidebar-close'),
    newNoteBtn: document.getElementById('new-note-btn'),
    newNoteBtnMobile: document.getElementById('new-note-btn-mobile'),
    welcomeCreateBtn: document.getElementById('welcome-create-btn'),
    searchInput: document.getElementById('search-input'),
    clearSearchBtn: document.getElementById('clear-search-btn'),
    sortSelect: document.getElementById('sort-select'),
    tagsList: document.getElementById('tags-list'),
    notesList: document.getElementById('notes-list'),
    notesCountBadge: document.getElementById('notes-count-badge'),
    storageStatusText: document.getElementById('storage-status-text'),
    
    // Welcome State
    welcomeContainer: document.getElementById('welcome-container'),
    
    // Editor panel
    editorContainer: document.getElementById('editor-container'),
    noteTitleInput: document.getElementById('note-title-input'),
    noteBodyEditor: document.getElementById('note-body-editor'),
    saveStatus: document.getElementById('save-status'),
    pinNoteBtn: document.getElementById('pin-note-btn'),
    deleteNoteBtn: document.getElementById('delete-note-btn'),
    colorPickerTrigger: document.getElementById('color-picker-trigger'),
    colorPalettePopover: document.getElementById('color-palette-popover'),
    
    // Editor Metrics
    lastUpdatedText: document.getElementById('last-updated-text'),
    wordCount: document.getElementById('word-count'),
    charCount: document.getElementById('char-count'),
    readTime: document.getElementById('read-time'),
    
    // Modals
    confirmDeleteModal: document.getElementById('confirm-delete-modal'),
    deleteCancelBtn: document.getElementById('delete-cancel-btn'),
    deleteConfirmBtn: document.getElementById('delete-confirm-btn')
};

let editor = null;
let saveTimeout = null;
let isSelectingNote = false;
let noteIdToDelete = null;

// Initialize Application
document.addEventListener('DOMContentLoaded', async () => {
    // 1. Initialize Storage and Load Notes
    const isIndexedDB = await storage.init();
    await notesManager.loadNotes();
    const storageStatusText = isIndexedDB ? 'Storage: IndexedDB' : 'Storage: LocalStorage (Fallback)';
    DOM.storageStatusText.textContent = storageStatusText;

    // 2. Initialize Rich Text Editor
    editor = new EditorController(DOM.noteBodyEditor, {
        onContentChange: (html) => handleEditorInput({ content: html }),
        onMetricsChange: (metrics) => updateEditorMetrics(metrics),
        onSelectionChange: (states) => updateToolbarStates(states)
    });

    // 3. Initialize Theme
    initTheme();

    // 4. Attach Event Listeners
    setupEventHandlers();

    // 5. Render Sidebar & Initial State
    renderTags();
    renderNotesList();
    
    // Select last active note if available, or stay in welcome state
    const savedActiveId = localStorage.getItem('lastActiveNoteId');
    if (savedActiveId && notesManager.getNote(savedActiveId)) {
        await selectNote(savedActiveId);
    } else {
        showWelcomeState();
    }

    // Initialize Lucide Icons
    lucide.createIcons();
});

/* ==========================================================================
   Theme & Preferences
   ========================================================================== */
function initTheme() {
    const savedTheme = localStorage.getItem('theme');
    const systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const theme = savedTheme || (systemPrefersDark ? 'dark' : 'light');
    
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
}

function toggleTheme() {
    const currentTheme = document.documentElement.getAttribute('data-theme');
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
    
    document.documentElement.setAttribute('data-theme', newTheme);
    localStorage.setItem('theme', newTheme);
}

/* ==========================================================================
   State Rendering (UI Updates)
   ========================================================================== */
function renderNotesList() {
    const notes = notesManager.getFilteredNotes();
    DOM.notesCountBadge.textContent = notes.length;

    if (notes.length === 0) {
        DOM.notesList.innerHTML = `
            <div class="empty-list-state">
                <i data-lucide="folder-open"></i>
                <p>No notes found</p>
            </div>
        `;
        lucide.createIcons();
        return;
    }

    DOM.notesList.innerHTML = notes.map(note => {
        const isActive = note.id === notesManager.activeNoteId ? 'active' : '';
        const isPinned = note.isPinned ? `
            <div class="card-pin-indicator" title="Pinned Note">
                <i data-lucide="pin"></i>
            </div>
        ` : '';
        
        const plainExcerpt = stripHTML(note.content || 'No content yet');
        const formattedDate = formatDate(note.updatedAt);
        const colorClass = note.color !== 'default' ? `color-${note.color}` : '';
        
        const tagsHTML = (note.tags || []).slice(0, 3).map(tag => `
            <span class="note-card-tag">#${tag}</span>
        `).join('');

        return `
            <div class="note-card ${isActive} ${colorClass}" data-id="${note.id}">
                ${isPinned}
                <h4 class="note-card-title">${escapeHTML(note.title || 'Untitled Note')}</h4>
                <p class="note-card-excerpt">${escapeHTML(plainExcerpt)}</p>
                <div class="note-card-meta">
                    <span>${formattedDate}</span>
                    <div class="note-card-tags">
                        ${tagsHTML}
                    </div>
                </div>
            </div>
        `;
    }).join('');

    lucide.createIcons();
}

function renderTags() {
    const tags = notesManager.getAllTags();
    
    // Always include a virtual "All Notes" tag
    const allActive = notesManager.selectedTag === null ? 'active' : '';
    let html = `
        <li class="tag-item ${allActive}" id="all-notes-tag">
            <i data-lucide="hash" style="width:12px; height:12px;"></i>
            <span>all-notes</span>
        </li>
    `;

    html += tags.map(tag => {
        const isActive = notesManager.selectedTag === tag.name ? 'active' : '';
        return `
            <li class="tag-item ${isActive}" data-tag="${tag.name}">
                <span>#${escapeHTML(tag.name)}</span>
                <span class="tag-count">${tag.count}</span>
            </li>
        `;
    }).join('');

    DOM.tagsList.innerHTML = html;
    lucide.createIcons();
}

function showWelcomeState() {
    notesManager.activeNoteId = null;
    localStorage.removeItem('lastActiveNoteId');
    
    DOM.welcomeContainer.style.display = 'flex';
    DOM.editorContainer.style.display = 'none';
    
    editor.setReadOnly(true);
    editor.clear();
    
    // Deselect all cards
    document.querySelectorAll('.note-card').forEach(card => card.classList.remove('active'));
}

async function selectNote(id) {
    if (isSelectingNote) return;
    isSelectingNote = true;

    try {
        if (saveTimeout) {
            clearTimeout(saveTimeout);
            await saveActiveNoteChanges();
        }

        const note = notesManager.getNote(id);
        if (!note) return;

        notesManager.activeNoteId = id;
        localStorage.setItem('lastActiveNoteId', id);

        DOM.welcomeContainer.style.display = 'none';
        DOM.editorContainer.style.display = 'flex';
        
        // Setup Editor values
        editor.setReadOnly(false);
        DOM.noteTitleInput.value = note.title || '';
        editor.setContent(note.content || '');
        
        // Color states
        updateEditorColor(note.color);
        updatePinButtonState(note.isPinned);

        // Save status
        updateSaveStatus('saved');
        DOM.lastUpdatedText.textContent = formatDate(note.updatedAt);
        
        // Update card selection active class
        document.querySelectorAll('.note-card').forEach(card => {
            card.classList.toggle('active', card.dataset.id === id);
        });

        // Close mobile drawer
        DOM.sidebar.classList.remove('open');
    } finally {
        isSelectingNote = false;
    }
}

/* ==========================================================================
   CRUD Events
   ========================================================================== */
async function handleCreateNote() {
    // Save any pending changes first
    if (saveTimeout) {
        clearTimeout(saveTimeout);
        await saveActiveNoteChanges();
    }

    const newNote = await notesManager.createNote('Untitled Note', '<p><br></p>');
    notesManager.activeNoteId = newNote.id;

    // Redraw list and tags
    renderNotesList();
    renderTags();
    
    // Focus the editor immediately
    await selectNote(newNote.id);
    DOM.noteTitleInput.focus();
    DOM.noteTitleInput.select();
}

function handleDeleteClick() {
    if (!notesManager.activeNoteId) return;
    noteIdToDelete = notesManager.activeNoteId;
    DOM.confirmDeleteModal.style.display = 'flex';
}

async function confirmDeleteNote() {
    if (noteIdToDelete) {
        // Clear active save timeout if we're deleting this note
        if (notesManager.activeNoteId === noteIdToDelete && saveTimeout) {
            clearTimeout(saveTimeout);
            saveTimeout = null;
        }

        await notesManager.deleteNote(noteIdToDelete);
        noteIdToDelete = null;
        
        DOM.confirmDeleteModal.style.display = 'none';
        
        renderNotesList();
        renderTags();
        
        // Select first note or show welcome screen
        const notes = notesManager.getFilteredNotes();
        if (notes.length > 0) {
            await selectNote(notes[0].id);
        } else {
            showWelcomeState();
        }
    }
}

/* ==========================================================================
   Auto-Save & Typing Handlers
   ========================================================================== */
function handleEditorInput(fields = {}) {
    if (!notesManager.activeNoteId) return;

    updateSaveStatus('saving');

    // 1. Instantly update UI Sidebar Card (Memory update)
    const activeCard = document.querySelector(`.note-card[data-id="${notesManager.activeNoteId}"]`);
    if (activeCard) {
        if ('title' in fields) {
            const titleEl = activeCard.querySelector('.note-card-title');
            if (titleEl) titleEl.textContent = fields.title.trim() || 'Untitled Note';
        }
        if ('content' in fields) {
            const excerptEl = activeCard.querySelector('.note-card-excerpt');
            if (excerptEl) excerptEl.textContent = stripHTML(fields.content) || 'No content yet';
        }
    }

    // 2. Debounce Storage Write
    if (saveTimeout) clearTimeout(saveTimeout);
    saveTimeout = setTimeout(async () => {
        await saveActiveNoteChanges();
    }, 1200); // 1.2-second typing delay before write
}

async function saveActiveNoteChanges() {
    if (!notesManager.activeNoteId) return;
    
    const title = DOM.noteTitleInput.value;
    const content = editor.getContent();

    try {
        const updated = await notesManager.updateNote(notesManager.activeNoteId, { title, content });
        
        // Update tags list on save completion (debounced tag compilation)
        renderTags();
        renderNotesList();
        DOM.lastUpdatedText.textContent = formatDate(updated.updatedAt);
        updateSaveStatus('saved');
    } catch (error) {
        console.error('Auto-save error:', error);
        updateSaveStatus('error');
    }
    
    saveTimeout = null;
}

/* ==========================================================================
   Toolbar and Feature Handlers
   ========================================================================== */
function updateToolbarStates(states) {
    document.querySelectorAll('.toolbar-btn[data-command]').forEach(btn => {
        const cmd = btn.dataset.command;
        const val = btn.dataset.value;
        
        let isActive = false;
        if (cmd === 'formatBlock') {
            isActive = states.heading && val === 'h2' || states.blockquote && val === 'blockquote';
        } else if (cmd === 'codeBlock') {
            isActive = false; // Code blocks don't map directly to native command query states
        } else {
            isActive = states[cmd] || false;
        }

        btn.classList.toggle('active', isActive);
    });
}

function updateEditorMetrics(metrics) {
    DOM.charCount.textContent = metrics.charCount;
    DOM.wordCount.textContent = metrics.wordCount;
    DOM.readTime.textContent = metrics.readingTime;
}

async function togglePin() {
    if (!notesManager.activeNoteId) return;

    const note = notesManager.getNote(notesManager.activeNoteId);
    const newPinState = !note.isPinned;

    await notesManager.updateNote(notesManager.activeNoteId, { isPinned: newPinState });
    
    updatePinButtonState(newPinState);
    renderNotesList();
}

function updatePinButtonState(isPinned) {
    DOM.pinNoteBtn.classList.toggle('pin-active', isPinned);
}

function toggleColorPicker() {
    const isVisible = DOM.colorPalettePopover.style.display === 'grid';
    DOM.colorPalettePopover.style.display = isVisible ? 'none' : 'grid';
}

async function selectNoteColor(colorName) {
    if (!notesManager.activeNoteId) return;

    // Update note model
    await notesManager.updateNote(notesManager.activeNoteId, { color: colorName });

    // Update swatches indicators
    document.querySelectorAll('.color-swatch').forEach(swatch => {
        swatch.classList.toggle('active', swatch.dataset.color === colorName);
    });

    // Update editor canvas & card borders
    updateEditorColor(colorName);
    renderNotesList();
    
    // Hide picker
    DOM.colorPalettePopover.style.display = 'none';
}

function updateEditorColor(colorName) {
    // Remove all color classes
    DOM.editorContainer.className = 'editor-container';
    if (colorName !== 'default') {
        DOM.editorContainer.classList.add(`color-${colorName}`);
    }
}

function updateSaveStatus(status) {
    let icon = 'cloud-check';
    let text = 'All changes saved';
    let colorClass = 'success';

    if (status === 'saving') {
        icon = 'loader';
        text = 'Saving...';
        colorClass = 'saving';
    } else if (status === 'error') {
        icon = 'alert-triangle';
        text = 'Storage full / failed';
        colorClass = 'danger';
    }

    DOM.saveStatus.innerHTML = `
        <i data-lucide="${icon}" class="status-icon ${colorClass}"></i>
        <span class="status-text">${text}</span>
    `;
    
    lucide.createIcons();
}

/* ==========================================================================
   Event Bindings & Handlers
   ========================================================================== */
function setupEventHandlers() {
    // Theme Toggling
    DOM.themeToggleBtn.addEventListener('click', toggleTheme);

    // Sidebar Mobile Toggles
    DOM.mobileSidebarOpen.addEventListener('click', () => DOM.sidebar.classList.add('open'));
    DOM.mobileSidebarClose.addEventListener('click', () => DOM.sidebar.classList.remove('open'));

    // Note Creation
    DOM.newNoteBtn.addEventListener('click', handleCreateNote);
    DOM.newNoteBtnMobile.addEventListener('click', handleCreateNote);
    DOM.welcomeCreateBtn.addEventListener('click', handleCreateNote);

    // Note Deletion Modal Triggering
    DOM.deleteNoteBtn.addEventListener('click', handleDeleteClick);
    DOM.deleteCancelBtn.addEventListener('click', () => DOM.confirmDeleteModal.style.display = 'none');
    DOM.deleteConfirmBtn.addEventListener('click', confirmDeleteNote);

    // Keyboard bindings for Modal (ESC to close, Enter to delete)
    window.addEventListener('keydown', (e) => {
        if (DOM.confirmDeleteModal.style.display === 'flex') {
            if (e.key === 'Escape') DOM.confirmDeleteModal.style.display = 'none';
            if (e.key === 'Enter') confirmDeleteNote();
        }
    });

    // Note Card Selection (clicks inside notes-list)
    DOM.notesList.addEventListener('click', async (e) => {
        const card = e.target.closest('.note-card');
        if (card) {
            await selectNote(card.dataset.id);
        }
    });

    // Editor Header / Pin and Color buttons
    DOM.pinNoteBtn.addEventListener('click', togglePin);
    DOM.colorPickerTrigger.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleColorPicker();
    });

    // Color Swatches Clicks
    document.querySelectorAll('.color-swatch').forEach(swatch => {
        swatch.addEventListener('click', () => {
            selectNoteColor(swatch.dataset.color);
        });
    });

    // Close color picker when clicking elsewhere
    document.addEventListener('click', () => {
        DOM.colorPalettePopover.style.display = 'none';
    });

    // Text formatting actions inside Toolbar
    document.querySelectorAll('.toolbar-btn[data-command]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const command = btn.dataset.command;
            const value = btn.dataset.value;
            editor.executeCommand(command, value);
        });
    });

    // Title Editing listener (instant visual feedback + debounced save)
    DOM.noteTitleInput.addEventListener('input', () => {
        handleEditorInput({ title: DOM.noteTitleInput.value });
    });

    // Search bar event listeners
    DOM.searchInput.addEventListener('input', () => {
        const value = DOM.searchInput.value;
        notesManager.searchQuery = value;
        DOM.clearSearchBtn.style.display = value ? 'block' : 'none';
        renderNotesList();
    });

    DOM.clearSearchBtn.addEventListener('click', () => {
        DOM.searchInput.value = '';
        notesManager.searchQuery = '';
        DOM.clearSearchBtn.style.display = 'none';
        renderNotesList();
        DOM.searchInput.focus();
    });

    // Sort Order Selector
    DOM.sortSelect.addEventListener('change', () => {
        notesManager.sortBy = DOM.sortSelect.value;
        renderNotesList();
    });

    // Tags Selection Filter (delegated listener)
    DOM.tagsList.addEventListener('click', (e) => {
        const tagItem = e.target.closest('.tag-item');
        if (!tagItem) return;

        if (tagItem.id === 'all-notes-tag') {
            notesManager.selectedTag = null;
        } else {
            notesManager.selectedTag = tagItem.dataset.tag;
        }

        // Refresh lists and active tag classes
        renderTags();
        renderNotesList();
    });

    // Keyboard Shortcuts (Save instantly, Pin note)
    window.addEventListener('keydown', (e) => {
        // Ctrl+S / Cmd+S: Save immediately
        if ((e.ctrlKey || e.metaKey) && e.key === 's') {
            e.preventDefault();
            if (saveTimeout) {
                clearTimeout(saveTimeout);
                saveActiveNoteChanges();
            }
        }
    });

    // Fallback Auto-save on page exit
    window.addEventListener('beforeunload', (e) => {
        if (saveTimeout) {
            e.preventDefault();
            e.returnValue = 'You have unsaved changes. Are you sure you want to leave?';
        }
    });
}

/* ==========================================================================
   Utilities
   ========================================================================== */
function stripHTML(html) {
    if (!html) return '';
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return doc.body.textContent || "";
}

function escapeHTML(str) {
    if (!str) return '';
    return str.replace(/[&<>'"]/g, 
        tag => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            "'": '&#39;',
            '"': '&quot;'
        }[tag] || tag)
    );
}

function formatDate(timestamp) {
    const date = new Date(timestamp);
    const now = new Date();
    
    // Check if date is today
    if (date.toDateString() === now.toDateString()) {
        return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    
    // Check if date is yesterday
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    if (date.toDateString() === yesterday.toDateString()) {
        return 'Yesterday';
    }
    
    // Default format: e.g. Jun 17
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}
