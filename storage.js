/**
 * StorageEngine handles data persistence for the Notes App.
 * It uses IndexedDB for scalable, non-blocking storage,
 * and falls back to LocalStorage if IndexedDB is unavailable or blocked.
 */
class StorageEngine {
    constructor() {
        this.dbName = 'NotesAppDB';
        this.storeName = 'notes';
        this.dbVersion = 1;
        this.db = null;
        this.useFallback = false;
    }

    /**
     * Initializes the storage database.
     * @returns {Promise<boolean>} True if IndexedDB was initialized, false if using fallback.
     */
    async init() {
        if (!window.indexedDB) {
            console.warn('IndexedDB not supported. Falling back to LocalStorage.');
            this.useFallback = true;
            return false;
        }

        try {
            this.db = await this._openDatabase();
            return true;
        } catch (error) {
            console.error('Failed to initialize IndexedDB, falling back to LocalStorage:', error);
            this.useFallback = true;
            return false;
        }
    }

    /**
     * Opens the IndexedDB database.
     * @private
     */
    _openDatabase() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(this.dbName, this.dbVersion);

            request.onerror = () => reject(request.error);
            request.onsuccess = () => resolve(request.result);

            request.onupgradeneeded = (event) => {
                const db = request.result;
                if (!db.objectStoreNames.contains(this.storeName)) {
                    db.createObjectStore(this.storeName, { keyPath: 'id' });
                }
            };
        });
    }

    /**
     * Retrieves all notes from storage.
     * @returns {Promise<Array>} List of notes.
     */
    async getAll() {
        if (this.useFallback) {
            try {
                const notesJSON = localStorage.getItem(this.storeName);
                return notesJSON ? JSON.parse(notesJSON) : [];
            } catch (error) {
                console.error('LocalStorage read error:', error);
                return [];
            }
        }

        return new Promise((resolve, reject) => {
            try {
                const transaction = this.db.transaction(this.storeName, 'readonly');
                const store = transaction.objectStore(this.storeName);
                const request = store.getAll();

                request.onsuccess = () => resolve(request.result || []);
                request.onerror = () => reject(request.error);
            } catch (error) {
                reject(error);
            }
        });
    }

    /**
     * Saves or updates a note in storage.
     * @param {Object} note Note object to save.
     */
    async save(note) {
        if (!note || !note.id) {
            throw new Error('Invalid note object');
        }

        if (this.useFallback) {
            try {
                const notes = await this.getAll();
                const index = notes.findIndex(n => n.id === note.id);
                if (index !== -1) {
                    notes[index] = note;
                } else {
                    notes.push(note);
                }
                localStorage.setItem(this.storeName, JSON.stringify(notes));
                return;
            } catch (error) {
                console.error('LocalStorage write error:', error);
                throw new Error('Storage space exceeded or write permission denied.');
            }
        }

        return new Promise((resolve, reject) => {
            try {
                const transaction = this.db.transaction(this.storeName, 'readwrite');
                const store = transaction.objectStore(this.storeName);
                const request = store.put(note);

                request.onsuccess = () => resolve();
                request.onerror = () => reject(request.error);
            } catch (error) {
                reject(error);
            }
        });
    }

    /**
     * Deletes a note by its ID.
     * @param {string} id The note ID to delete.
     */
    async delete(id) {
        if (!id) return;

        if (this.useFallback) {
            try {
                const notes = await this.getAll();
                const filtered = notes.filter(n => n.id !== id);
                localStorage.setItem(this.storeName, JSON.stringify(filtered));
                return;
            } catch (error) {
                console.error('LocalStorage delete error:', error);
                throw error;
            }
        }

        return new Promise((resolve, reject) => {
            try {
                const transaction = this.db.transaction(this.storeName, 'readwrite');
                const store = transaction.objectStore(this.storeName);
                const request = store.delete(id);

                request.onsuccess = () => resolve();
                request.onerror = () => reject(request.error);
            } catch (error) {
                reject(error);
            }
        });
    }
}

// Export as ES module
export const storage = new StorageEngine();
