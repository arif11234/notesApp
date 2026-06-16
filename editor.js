/**
 * EditorController manages the contenteditable area, provides rich text formatting commands,
 * cleans up pasted content, and calculates writing metrics (words, chars, reading time).
 */
export class EditorController {
    /**
     * @param {HTMLElement} editorElement The contenteditable div.
     * @param {Object} options Callback functions.
     * @param {Function} options.onContentChange Called when content is updated.
     * @param {Function} options.onMetricsChange Called with word/char count updates.
     * @param {Function} options.onSelectionChange Called when cursor position or styles change.
     */
    constructor(editorElement, options = {}) {
        this.element = editorElement;
        this.options = options;
        this.isActive = false;

        this._setupListeners();
    }

    /**
     * Set active note content.
     */
    setContent(html) {
        // Prevent caret jumping if we update with identical html
        if (this.element.innerHTML !== html) {
            this.element.innerHTML = html || '<p><br></p>';
        }

        // Trigger check to set/remove data-empty
        const currentHtml = this.element.innerHTML.trim();
        const isEmpty = currentHtml === '' || currentHtml === '<br>' || currentHtml === '<p><br></p>';
        if (isEmpty) {
            this.element.innerHTML = '<p><br></p>';
            this.element.setAttribute('data-empty', 'true');
        } else {
            this.element.removeAttribute('data-empty');
        }

        this.updateMetrics();
    }

    /**
     * Get editor content.
     */
    getContent() {
        return this.element.innerHTML;
    }

    /**
     * Focus the editor and place cursor at the end.
     */
    focus() {
        this.element.focus();
        // Move caret to the end
        if (typeof window.getSelection !== 'undefined' && typeof document.createRange !== 'undefined') {
            const range = document.createRange();
            range.selectNodeContents(this.element);
            range.collapse(false);
            const selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(range);
        }
    }

    /**
     * Clears editor content and resets to placeholder state.
     */
    clear() {
        this.element.innerHTML = '';
        this.updateMetrics();
    }

    /**
     * Enables or disables editing.
     */
    setReadOnly(readOnly) {
        this.element.contentEditable = !readOnly;
        this.isActive = !readOnly;
    }

    /**
     * Executes rich text formatting commands.
     */
    executeCommand(command, value = null) {
        if (!this.isActive) return;

        this.element.focus();

        if (command === 'formatBlock' && value === 'blockquote') {
            // Toggle blockquote
            const isBlockquote = document.queryCommandValue('formatBlock') === 'blockquote';
            document.execCommand('formatBlock', false, isBlockquote ? 'p' : 'blockquote');
        } else if (command === 'codeBlock') {
            // Custom code block styling using pre tags
            const selection = window.getSelection();
            if (selection.rangeCount) {
                const range = selection.getRangeAt(0);
                const pre = document.createElement('pre');
                const code = document.createElement('code');
                code.textContent = range.toString() || 'Code snippet';
                pre.appendChild(code);
                range.deleteContents();
                range.insertNode(pre);
                // Position caret after the code block
                range.setStartAfter(pre);
                range.collapse(true);
                selection.removeAllRanges();
                selection.addRange(range);
            }
        } else {
            document.execCommand(command, false, value);
        }

        // Trigger change
        this._handleUpdate();
    }

    /**
     * Computes characters, words, and estimated reading time.
     */
    updateMetrics() {
        const text = this.element.innerText || this.element.textContent || '';
        const cleanText = text.trim();

        const charCount = cleanText.length;
        const wordCount = cleanText === '' ? 0 : cleanText.split(/\s+/).length;
        const readingTime = Math.max(1, Math.ceil(wordCount / 200)); // Average 200 wpm

        if (this.options.onMetricsChange) {
            this.options.onMetricsChange({
                charCount,
                wordCount,
                readingTime
            });
        }
    }

    /**
     * Setup event listeners for the editor.
     * @private
     */
    _setupListeners() {
        // Core changes
        this.element.addEventListener('input', () => this._handleUpdate());

        // Keyboard navigation and shortcuts
        this.element.addEventListener('keyup', (e) => {
            this._handleSelectionChange();
            // Trigger auto-save on major key releases (like space, enter)
            if (e.key === ' ' || e.key === 'Enter') {
                this._handleUpdate();
            }
        });

        // Mouse clicks inside editor
        this.element.addEventListener('mouseup', () => {
            this._handleSelectionChange();
        });

        // Clean up formatting on paste
        this.element.addEventListener('paste', (e) => {
            e.preventDefault();
            const text = e.clipboardData.getData('text/plain');
            const html = e.clipboardData.getData('text/html');

            if (html) {
                // Parse and sanitize HTML to prevent injecting class names, custom styles, script tags
                const sanitizedHTML = this._sanitizeHTML(html);
                document.execCommand('insertHTML', false, sanitizedHTML);
            } else {
                // If only plain text is available, insert text formatting
                document.execCommand('insertText', false, text);
            }

            this._handleUpdate();
        });
    }

    /**
     * Debounced or standard update coordinator.
     * @private
     */
    _handleUpdate() {
        // Enforce basic tag structures if editor becomes entirely empty
        const html = this.element.innerHTML.trim();
        const isEmpty = html === '' || html === '<br>' || html === '<p><br></p>';
        if (isEmpty) {
            this.element.innerHTML = '<p><br></p>';
            this.element.setAttribute('data-empty', 'true');
        } else {
            this.element.removeAttribute('data-empty');
        }

        this.updateMetrics();

        if (this.options.onContentChange) {
            this.options.onContentChange(this.element.innerHTML);
        }
    }

    /**
     * Highlights toolbar buttons matching the style at the current cursor selection.
     * @private
     */
    _handleSelectionChange() {
        if (!this.isActive || !this.options.onSelectionChange) return;

        const formatBlockVal = String(document.queryCommandValue('formatBlock')).toLowerCase();
        const states = {
            bold: document.queryCommandState('bold'),
            italic: document.queryCommandState('italic'),
            underline: document.queryCommandState('underline'),
            unorderedList: document.queryCommandState('insertUnorderedList'),
            orderedList: document.queryCommandState('insertOrderedList'),
            blockquote: formatBlockVal.includes('blockquote'),
            heading: formatBlockVal.includes('h2')
        };

        this.options.onSelectionChange(states);
    }

    /**
     * Simple client-side HTML sanitizer for paste operations.
     * Strips styles, classes, scripts, leaving only structural markup.
     * @private
     */
    _sanitizeHTML(htmlString) {
        const parser = new DOMParser();
        const doc = parser.parseFromString(htmlString, 'text/html');
        
        const cleanNode = (node) => {
            if (node.nodeType === Node.TEXT_NODE) {
                return node.cloneNode(true);
            }

            if (node.nodeType === Node.ELEMENT_NODE) {
                const tagName = node.tagName.toLowerCase();
                
                // Allow list of clean structural tags
                const allowedTags = ['p', 'br', 'b', 'strong', 'i', 'em', 'u', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'blockquote', 'pre', 'code'];
                
                if (allowedTags.includes(tagName)) {
                    const cleanElement = document.createElement(tagName);
                    
                    // Recursively clean and append children
                    node.childNodes.forEach(child => {
                        cleanElement.appendChild(cleanNode(child));
                    });
                    
                    return cleanElement;
                }
            }
            
            // Create a document fragment to hold text contents of ignored elements
            const fragment = document.createDocumentFragment();
            node.childNodes.forEach(child => {
                fragment.appendChild(cleanNode(child));
            });
            return fragment;
        };

        const cleanFragment = document.createDocumentFragment();
        doc.body.childNodes.forEach(child => {
            cleanFragment.appendChild(cleanNode(child));
        });

        const tempContainer = document.createElement('div');
        tempContainer.appendChild(cleanFragment);
        return tempContainer.innerHTML;
    }
}
