import { store } from './storage.js';

// XOR-based obfuscation. The key is a random per-install value stored in
// localStorage. This is obfuscation, not encryption — anyone with read
// access to localStorage can recover the token. The `v1:` prefix lets
// decrypt() detect a key mismatch instead of silently returning garbage
// (which would otherwise get sent to GitLab and trigger clearToken on 401).
export const Crypto = {
    getKey() {
        let key = store.get('tokenKey');
        if (!key) {
            const bytes = new Uint8Array(16);
            crypto.getRandomValues(bytes);
            key = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
            store.set('tokenKey', key);
        }
        return key;
    },

    encrypt(text) {
        const key = this.getKey();
        const marked = 'v1:' + text;
        let result = '';
        for (let i = 0; i < marked.length; i++) {
            result += String.fromCharCode(marked.charCodeAt(i) ^ key.charCodeAt(i % key.length));
        }
        return btoa(result);
    },

    decrypt(encoded) {
        try {
            const text = atob(encoded);
            const key = this.getKey();
            let result = '';
            for (let i = 0; i < text.length; i++) {
                result += String.fromCharCode(text.charCodeAt(i) ^ key.charCodeAt(i % key.length));
            }
            if (!result.startsWith('v1:')) return null;
            return result.slice(3);
        } catch (e) {
            return null;
        }
    }
};
