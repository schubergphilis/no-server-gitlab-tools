// Small DOM helpers shared across modules, to cut repetitive
// getElementById / addEventListener / style.display boilerplate.

export const byId = (id) => document.getElementById(id);

// Attach an event listener by element id; no-op if the element is absent.
export function on(id, event, handler) {
    const el = byId(id);
    if (el) el.addEventListener(event, handler);
}

export function show(id, display = 'block') {
    const el = byId(id);
    if (el) el.style.display = display;
}

export function hide(id) {
    const el = byId(id);
    if (el) el.style.display = 'none';
}

// Copy text to the clipboard and briefly flash a "Copied" confirmation on the
// button. Shared by the JSON and Base64 tools.
export async function copyToClipboard(button, text) {
    if (!text) return;
    try {
        await navigator.clipboard.writeText(text);
        const original = button.innerHTML;
        button.innerHTML = '<i class="check icon"></i>Copied';
        setTimeout(() => { button.innerHTML = original; }, 1500);
    } catch (e) {
        // clipboard API can fail on insecure contexts; fall back silently
    }
}

// Escape a string for safe interpolation into innerHTML, both as element text
// and inside quoted attribute values (", ' are escaped too).
export function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// Marks a project card as the selected one (and clears the others), across
// both the search results and the recent-projects list.
export function selectCard(card) {
    document.querySelectorAll('.project-card, .recent-project-card').forEach(c => c.classList.remove('is-selected'));
    card.classList.add('is-selected');
}
