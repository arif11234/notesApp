import { storage } from './storage.js';

/**
 * NotesManager manages the application state, filtering, searching, 
 * tag extraction, and coordination with the storage layer.
 */
class NotesManager {
    constructor() {
        this.notes = [];
        this.activeNoteId = null;
        this.selectedTag = null;
        this.searchQuery = '';
        this.sortBy = 'updated'; // 'updated', 'created', 'title'
    }

    /**
     * Initial load of all notes from storage.
     */
    async loadNotes() {
        this.notes = await storage.getAll();
        return this.notes;
    }

    /**
     * Creates a new note with default fields.
     */
    async createNote(title = '', content = '') {
        const now = Date.now();
        const newNote = {
            id: 'note_' + Math.random().toString(36).substr(2, 9) + '_' + now,
            title: title.trim(),
            content: content,
            createdAt: now,
            updatedAt: now,
            isPinned: false,
            color: 'default', // default theme color
            tags: this.extractTags(title + ' ' + content)
        };

        this.notes.push(newNote);
        await storage.save(newNote);
        return newNote;
    }

    /**
     * Updates an existing note.
     * Parses tags from both the title and text content.
     */
    async updateNote(id, fields = {}) {
        const noteIndex = this.notes.findIndex(n => n.id === id);
        if (noteIndex === -1) {
            throw new Error(`Note with ID ${id} not found.`);
        }

        const note = this.notes[noteIndex];
        const updatedNote = {
            ...note,
            ...fields,
            updatedAt: Date.now()
        };

        // Recalculate tags if title or content changed
        if ('title' in fields || 'content' in fields) {
            const fullText = (updatedNote.title || '') + ' ' + (updatedNote.content || '');
            updatedNote.tags = this.extractTags(fullText);
        }

        this.notes[noteIndex] = updatedNote;
        await storage.save(updatedNote);
        return updatedNote;
    }

    /**
     * Deletes a note permanently.
     */
    async deleteNote(id) {
        this.notes = this.notes.filter(n => n.id !== id);
        if (this.activeNoteId === id) {
            this.activeNoteId = null;
        }
        await storage.delete(id);
    }

    /**
     * Retrieves a note by its ID.
     */
    getNote(id) {
        return this.notes.find(n => n.id === id) || null;
    }

    /**
     * Filters and sorts the list of notes.
     * Pinned notes are always displayed at the very top.
     */
    getFilteredNotes() {
        let filtered = [...this.notes];

        // Apply tag filter
        if (this.selectedTag) {
            filtered = filtered.filter(n => n.tags.includes(this.selectedTag));
        }

        // Apply search query (checks title and text content)
        if (this.searchQuery.trim()) {
            const query = this.searchQuery.toLowerCase().trim();
            filtered = filtered.filter(n => {
                const textContent = this._stripHTML(n.content || '').toLowerCase();
                const title = (n.title || '').toLowerCase();
                return title.includes(query) || textContent.includes(query);
            });
        }

        // Sort notes
        filtered.sort((a, b) => {
            // Pinned status gets absolute priority
            if (a.isPinned && !b.isPinned) return -1;
            if (!a.isPinned && b.isPinned) return 1;

            // Secondary sorting criteria
            if (this.sortBy === 'updated') {
                return b.updatedAt - a.updatedAt;
            } else if (this.sortBy === 'created') {
                return b.createdAt - a.createdAt;
            } else if (this.sortBy === 'title') {
                return (a.title || 'Untitled').localeCompare(b.title || 'Untitled');
            }
            return 0;
        });

        return filtered;
    }

    /**
     * Aggregates all unique tags across notes and returns them with counts.
     * @returns {Array<{name: string, count: number}>}
     */
    getAllTags() {
        const tagCounts = {};
        this.notes.forEach(note => {
            if (Array.isArray(note.tags)) {
                note.tags.forEach(tag => {
                    tagCounts[tag] = (tagCounts[tag] || 0) + 1;
                });
            }
        });

        return Object.entries(tagCounts)
            .map(([name, count]) => ({ name, count }))
            .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    }

    /**
     * Helper to extract tags prefixed with '#' (e.g. #work, #personal).
     * Prevents pulling tags from HTML attribute values or styles by stripping HTML first.
     */
    extractTags(textOrHTML) {
        const plainText = this._stripHTML(textOrHTML);
        // Match standard hashtag pattern, e.g., #tag, #work-life, #notes_123.
        // Exclude # followed by only numbers (like hex colors or list numbers).
        const regex = /(?:^|\s)#([a-zA-Z_\-][a-zA-Z0-9_\-]*)/g;
        const tags = new Set();
        let match;

        while ((match = regex.exec(plainText)) !== null) {
            tags.add(match[1].toLowerCase());
        }

        return Array.from(tags);
    }

    /**
     * Utility to strip HTML tags for search indexing and tag parsing.
     * @private
     */
    _stripHTML(html) {
        if (!html) return '';
        const doc = new DOMParser().parseFromString(html, 'text/html');
        return doc.body.textContent || "";
    }
}

export const notesManager = new NotesManager();
