import { byId, hide } from './dom.js';

// Top-right badge: avatar (falls back to an icon if it can't be loaded, e.g.
// when the instance only serves avatars to logged-in browser sessions) + name.

export function showUserBadge(user) {
    const badge = byId('userBadge');
    const img = byId('userAvatar');
    const fallback = byId('userAvatarFallback');

    byId('userDisplayName').textContent = user.name || user.username;
    badge.title = `${user.name || ''} (@${user.username})`.trim();
    badge.href = user.web_url || '#';
    badge.style.display = 'inline-flex';

    img.style.display = 'none';
    fallback.style.display = '';
    if (user.avatar_url) {
        img.onload = () => {
            img.style.display = '';
            fallback.style.display = 'none';
        };
        img.onerror = () => {
            img.style.display = 'none';
            fallback.style.display = '';
        };
        img.src = user.avatar_url;
    }
}

export function hideUserBadge() {
    hide('userBadge');
    byId('userAvatar').removeAttribute('src');
}
