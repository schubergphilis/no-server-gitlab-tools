import forge from 'node-forge';
import { createEditor } from './editors.js';
import { byId, on, escapeHtml } from './dom.js';

let certEditor = null;

export function initCert() {
    const textarea = byId('certInput');
    if (textarea) {
        certEditor = createEditor(textarea, { mode: null, lineNumbers: false });
    }

    on('certParseButton', 'click', parseCertificates);
    on('certClearButton', 'click', clearCertificates);
}

export function refreshCert() {
    if (certEditor) certEditor.refresh();
}

function clearCertificates() {
    if (certEditor) certEditor.setValue('');
    byId('certError').style.display = 'none';
    byId('certResults').innerHTML = '';
}

function parseCertificates() {
    if (!certEditor) return;
    const pem = certEditor.getValue();
    const results = byId('certResults');
    const errorEl = byId('certError');
    results.innerHTML = '';
    errorEl.style.display = 'none';

    if (!pem.trim()) return;

    const blocks = pem.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g);
    if (!blocks || blocks.length === 0) {
        errorEl.textContent = 'No certificate blocks found. Paste a PEM-formatted X.509 certificate.';
        errorEl.style.display = 'block';
        return;
    }

    blocks.forEach((block, idx) => {
        try {
            const cert = forge.pki.certificateFromPem(block);
            results.appendChild(renderCertificate(cert, idx + 1, blocks.length));
        } catch (e) {
            const errBox = document.createElement('div');
            errBox.className = 'ui error message';
            errBox.innerHTML = `<strong>Certificate ${idx + 1}:</strong> Failed to parse — ${escapeHtml(e.message)}`;
            results.appendChild(errBox);
        }
    });
}

function renderCertificate(cert, idx, total) {
    const subject = formatDN(cert.subject);
    const issuer = formatDN(cert.issuer);
    const notBefore = cert.validity.notBefore;
    const notAfter = cert.validity.notAfter;
    const now = new Date();
    const daysRemaining = Math.floor((notAfter - now) / (1000 * 60 * 60 * 24));
    const daysSinceValid = Math.floor((now - notBefore) / (1000 * 60 * 60 * 24));

    const certDer = forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes();
    const sha256 = forge.md.sha256.create().update(certDer).digest().toHex();
    const sha1 = forge.md.sha1.create().update(certDer).digest().toHex();

    const san = cert.extensions.find(e => e.name === 'subjectAltName');
    const sanList = san ? san.altNames.map(n => n.value) : [];

    const keyUsage = cert.extensions.find(e => e.name === 'keyUsage');
    const extKeyUsage = cert.extensions.find(e => e.name === 'extKeyUsage');
    const basicConstraints = cert.extensions.find(e => e.name === 'basicConstraints');

    const publicKey = cert.publicKey;
    let keyInfo = 'Unknown';
    if (publicKey && publicKey.n) keyInfo = `RSA ${publicKey.n.bitLength()} bits`;
    else if (publicKey && publicKey.curve) keyInfo = `EC (${publicKey.curve})`;

    const sigAlgo = forge.pki.oids[cert.signatureOid] || cert.signatureOid;

    const expiryClass = daysRemaining < 0 ? 'cert-expired' : daysRemaining < 30 ? 'cert-warn' : 'cert-ok';
    const expiryText = daysRemaining < 0
        ? `expired ${-daysRemaining} days ago`
        : `${daysRemaining} days remaining`;

    const startClass = daysSinceValid < 0 ? 'cert-expired' : 'cert-ok';
    const startText = daysSinceValid < 0
        ? `not yet valid, ${-daysSinceValid} days to go`
        : `valid since ${daysSinceValid} days ago`;

    const div = document.createElement('div');
    div.className = 'ui segment cert-card';
    div.innerHTML = `
        <h4 class="ui header">
            ${total > 1 ? `Certificate ${idx} of ${total}` : 'Certificate'}
            <div class="sub header">${escapeHtml(getCN(cert.subject))}</div>
        </h4>
        <table class="ui very basic compact unstackable table cert-table">
            <tbody>
                <tr><td>Subject</td><td>${escapeHtml(subject)}</td></tr>
                <tr><td>Issuer</td><td>${escapeHtml(issuer)}</td></tr>
                <tr><td>Serial</td><td><code>${escapeHtml(cert.serialNumber)}</code></td></tr>
                <tr><td>Valid From</td><td>${escapeHtml(notBefore.toISOString())} <span class="${startClass}">(${startText})</span></td></tr>
                <tr><td>Valid Until</td><td>${escapeHtml(notAfter.toISOString())} <span class="${expiryClass}">(${expiryText})</span></td></tr>
                <tr><td>Public Key</td><td>${escapeHtml(keyInfo)}</td></tr>
                <tr><td>Signature</td><td>${escapeHtml(sigAlgo)}</td></tr>
                <tr><td>SHA-256</td><td><code class="cert-fp">${formatFingerprint(sha256)}</code></td></tr>
                <tr><td>SHA-1</td><td><code class="cert-fp">${formatFingerprint(sha1)}</code></td></tr>
                ${sanList.length ? `<tr><td>Subject Alt Names</td><td>${sanList.map(escapeHtml).join('<br>')}</td></tr>` : ''}
                ${keyUsage ? `<tr><td>Key Usage</td><td>${escapeHtml(formatKeyUsage(keyUsage))}</td></tr>` : ''}
                ${extKeyUsage ? `<tr><td>Extended Key Usage</td><td>${escapeHtml(formatExtKeyUsage(extKeyUsage))}</td></tr>` : ''}
                ${basicConstraints ? `<tr><td>Basic Constraints</td><td>CA: ${basicConstraints.cA ? 'true' : 'false'}${basicConstraints.pathLenConstraint !== undefined ? `, path length: ${basicConstraints.pathLenConstraint}` : ''}</td></tr>` : ''}
            </tbody>
        </table>
    `;
    return div;
}

function formatDN(dn) {
    return dn.attributes.map(a => `${a.shortName || a.name || a.type}=${a.value}`).join(', ');
}

function getCN(dn) {
    const cn = dn.attributes.find(a => a.shortName === 'CN');
    return cn ? cn.value : '(no CN)';
}

function formatFingerprint(hex) {
    return hex.match(/.{2}/g).join(':').toUpperCase();
}

function formatKeyUsage(ku) {
    const flags = ['digitalSignature', 'nonRepudiation', 'keyEncipherment', 'dataEncipherment',
                   'keyAgreement', 'keyCertSign', 'cRLSign', 'encipherOnly', 'decipherOnly'];
    return flags.filter(f => ku[f]).join(', ') || '(none)';
}

function formatExtKeyUsage(eku) {
    const known = ['serverAuth', 'clientAuth', 'codeSigning', 'emailProtection', 'timeStamping', 'OCSPSigning'];
    const found = known.filter(k => eku[k]);
    return found.length ? found.join(', ') : Object.keys(eku).filter(k => k !== 'id' && k !== 'critical' && k !== 'name' && k !== 'value').join(', ');
}
