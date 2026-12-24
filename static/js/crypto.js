/**
 * AVIGNA Zero-Knowledge Hybrid Post-Quantum Vault (NIST FIPS 203 ML-KEM-768 + AES-256-GCM)
 * Combines PBKDF2-HMAC-SHA-512 classical passphrase key material with ML-KEM-768 sharedSecret
 * via SHA-256 to derive the final AES-256-GCM key before storage.
 *
 * Dual-Mode Storage:
 * - Local Server / Desktop Mode: persists ciphertext in SQLite via /api/*
 * - Static / GitHub Pages Mode: persists ciphertext in browser IndexedDB
 */

const VERIFIER_PLAINTEXT = 'AVIGNA_VAULT_VERIFIER_V1';
const KDF_ITERATIONS = 310000;
const LEGACY_KDF_ITERATIONS = 210000;
const IDB_NAME = 'avigna_encrypted_vault_db';
const IDB_VERSION = 1;

const enc = new TextEncoder();
const dec = new TextDecoder();
let cachedMlKem768 = null;
let cachedMlDsa65 = null;
let cachedSlhDsa128f = null;

async function loadMlKem768() {
  if (cachedMlKem768) return cachedMlKem768;
  try {
    const localUrl = new URL('./js/vendor/ml-kem.js', document.baseURI || window.location.href).href;
    const mod = await import(localUrl);
    if (mod?.ml_kem768) {
      cachedMlKem768 = mod.ml_kem768;
      return cachedMlKem768;
    }
  } catch {
    // Fallback to esm.sh CDN if local vendored bundle is unavailable
  }
  const cdnMod = await import('https://esm.sh/@noble/post-quantum@0.4.1/es2022/ml-kem.bundle.mjs');
  cachedMlKem768 = cdnMod.ml_kem768;
  return cachedMlKem768;
}

async function loadMlDsa65() {
  if (cachedMlDsa65) return cachedMlDsa65;
  try {
    const localUrl = new URL('./js/vendor/ml-dsa.js', document.baseURI || window.location.href).href;
    const mod = await import(localUrl);
    if (mod?.ml_dsa65) {
      cachedMlDsa65 = mod.ml_dsa65;
      return cachedMlDsa65;
    }
  } catch {}
  const cdnMod = await import('https://esm.sh/@noble/post-quantum@0.4.1/es2022/ml-dsa.bundle.mjs');
  cachedMlDsa65 = cdnMod.ml_dsa65;
  return cachedMlDsa65;
}

async function loadSlhDsa128f() {
  if (cachedSlhDsa128f) return cachedSlhDsa128f;
  try {
    const localUrl = new URL('./js/vendor/slh-dsa.js', document.baseURI || window.location.href).href;
    const mod = await import(localUrl);
    if (mod?.slh_dsa_sha2_128f) {
      cachedSlhDsa128f = mod.slh_dsa_sha2_128f;
      return cachedSlhDsa128f;
    }
  } catch {}
  const cdnMod = await import('https://esm.sh/@noble/post-quantum@0.4.1/es2022/slh-dsa.bundle.mjs');
  cachedSlhDsa128f = cdnMod.slh_dsa_sha2_128f;
  return cachedSlhDsa128f;
}

export function bufToB64(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export function b64ToBuf(b64) {
  const bin = atob(String(b64 || '').trim());
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function openIdb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('records')) db.createObjectStore('records', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(storeName, key) {
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

async function idbGetAll(storeName) {
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(storeName, val) {
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(val);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbDelete(storeName, key) {
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbClearAll() {
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['meta', 'records'], 'readwrite');
    tx.objectStore('meta').clear();
    tx.objectStore('records').clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getMlKem768() {
  return loadMlKem768();
}

export async function getMlDsa65() {
  return loadMlDsa65();
}

export async function getSlhDsa128f() {
  return loadSlhDsa128f();
}

export async function initializeQuantumVault(masterPassphrase, saltB64 = null) {
  const pq = await loadMlKem768();
  const { publicKey, secretKey } = pq.keygen();
  const { cipherText, sharedSecret } = pq.encapsulate(publicKey);

  const saltBytes = saltB64 ? b64ToBuf(saltB64) : enc.encode('AVIGNA-PQC-SALT');
  const passKey = await crypto.subtle.importKey('raw', enc.encode(masterPassphrase), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const fullBits = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: saltBytes, iterations: KDF_ITERATIONS, hash: 'SHA-512' },
      passKey,
      512
    )
  );
  const classicalBits = fullBits.slice(0, 32);
  const wrappingBits = fullBits.slice(32, 64);

  const hybridMaterial = new Uint8Array(classicalBits.length + sharedSecret.length);
  hybridMaterial.set(classicalBits, 0);
  hybridMaterial.set(sharedSecret, classicalBits.length);
  const digest = await crypto.subtle.digest('SHA-256', hybridMaterial);

  const hybridAesKey = await crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt',
  ]);
  const wrappingKey = await crypto.subtle.importKey('raw', wrappingBits, { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt',
  ]);
  const skIv = crypto.getRandomValues(new Uint8Array(12));
  const skCipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: skIv },
    wrappingKey,
    enc.encode(JSON.stringify({ sk: bufToB64(secretKey) }))
  );

  const pqPublicKeyHex = Array.from(publicKey.slice(0, 16))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  return {
    hybridAesKey,
    pqPublicKeyHex,
    pqCipherText: cipherText,
    pqSecretKey: secretKey,
    algorithm: 'Hybrid ML-KEM-768 + AES-256-GCM',
    pqcMeta: {
      algorithm: 'Hybrid ML-KEM-768 + AES-256-GCM',
      nistStandard: 'NIST FIPS 203',
      pqPublicKey: bufToB64(publicKey),
      pqPublicKeyHex,
      pqCipherText: bufToB64(cipherText),
      pqSkIv: bufToB64(skIv),
      pqSkCt: bufToB64(skCipher),
      kdfHash: 'SHA-512',
    },
  };
}

export class AvignaVault {
  constructor() {
    this.key = null;
    this.saltB64 = null;
    this.iterations = KDF_ITERATIONS;
    this.fingerprint = null;
    this.pqcActive = false;
    this.pqPublicKeyHex = '';
    this.algorithm = 'AES-256-GCM';
    this.storageMode = 'detecting'; // 'sqlite' | 'indexeddb'
  }

  isUnlocked() {
    return this.key !== null;
  }

  lock() {
    this.key = null;
    this.fingerprint = null;
    this.pqcActive = false;
    this.pqPublicKeyHex = '';
    this.algorithm = 'AES-256-GCM';
  }

  async detectBackend() {
    if (this.storageMode !== 'detecting') return this.storageMode === 'sqlite';
    if (typeof location !== 'undefined' && location.hostname.endsWith('github.io')) {
      this.storageMode = 'indexeddb';
      return false;
    }
    try {
      const res = await fetch('./api/vault', { cache: 'no-store' });
      const ct = res.headers.get('content-type') || '';
      if (res.ok && ct.includes('application/json')) {
        this.storageMode = 'sqlite';
        return true;
      }
    } catch {
      // Static host (e.g., GitHub Pages)
    }
    this.storageMode = 'indexeddb';
    return false;
  }

  async deriveKey(passphrase, saltB64, iterations = LEGACY_KDF_ITERATIONS) {
    const baseKey = await crypto.subtle.importKey(
      'raw',
      enc.encode(passphrase),
      'PBKDF2',
      false,
      ['deriveKey']
    );
    const saltBytes = b64ToBuf(saltB64);
    return crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: saltBytes,
        iterations,
        hash: 'SHA-256',
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async deriveHybridParts(passphrase, saltB64, iterations = KDF_ITERATIONS) {
    const baseKey = await crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, [
      'deriveBits',
    ]);
    const fullBits = new Uint8Array(
      await crypto.subtle.deriveBits(
        { name: 'PBKDF2', salt: b64ToBuf(saltB64), iterations, hash: 'SHA-512' },
        baseKey,
        512
      )
    );
    const classicalBits = fullBits.slice(0, 32);
    const wrappingKey = await crypto.subtle.importKey(
      'raw',
      fullBits.slice(32, 64),
      { name: 'AES-GCM' },
      false,
      ['encrypt', 'decrypt']
    );
    return { classicalBits, wrappingKey };
  }

  async computeFingerprint(saltB64, verifierCtB64) {
    const digest = await crypto.subtle.digest(
      'SHA-256',
      enc.encode(`${saltB64}:${verifierCtB64}`)
    );
    return Array.from(new Uint8Array(digest))
      .slice(0, 6)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join(':')
      .toUpperCase();
  }

  async encryptJson(obj, customKey = this.key) {
    if (!customKey) throw new Error('Vault is locked');
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const plaintext = enc.encode(JSON.stringify(obj));
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      customKey,
      plaintext
    );
    return {
      iv: bufToB64(iv),
      ct: bufToB64(ciphertext),
    };
  }

  async decryptJson(ivB64, ctB64, customKey = this.key) {
    if (!customKey) throw new Error('Vault is locked');
    const iv = b64ToBuf(ivB64);
    const ct = b64ToBuf(ctB64);
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      customKey,
      ct
    );
    return JSON.parse(dec.decode(decrypted));
  }

  async getStatus() {
    const useBackend = await this.detectBackend();
    if (useBackend) {
      const res = await fetch('./api/vault');
      if (!res.ok) throw new Error('Failed to contact vault server');
      return res.json();
    }

    const meta = await idbGet('meta', 1);
    const records = await idbGetAll('records');
    const counts = {};
    for (const r of records) {
      counts[r.collection] = (counts[r.collection] || 0) + 1;
    }
    return meta ? { initialized: true, meta, counts } : { initialized: false, counts };
  }

  async initialize(passphrase) {
    const useBackend = await this.detectBackend();
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const saltB64 = bufToB64(salt);
    const quantum = await initializeQuantumVault(passphrase, saltB64);
    const key = quantum.hybridAesKey;
    const verifier = await this.encryptJson({ check: VERIFIER_PLAINTEXT }, key);

    if (useBackend) {
      const res = await fetch('./api/vault/init', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          salt: saltB64,
          verifierIv: verifier.iv,
          verifierCt: verifier.ct,
          iterations: KDF_ITERATIONS,
          pqcMeta: quantum.pqcMeta,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Vault initialization failed');
      }
    } else {
      const now = new Date().toISOString();
      await idbPut('meta', {
        id: 1,
        salt: saltB64,
        verifier_iv: verifier.iv,
        verifier_ct: verifier.ct,
        kdf_iterations: KDF_ITERATIONS,
        pqc_meta: quantum.pqcMeta,
        created_at: now,
        updated_at: now,
      });
    }

    this.key = key;
    this.saltB64 = saltB64;
    this.iterations = KDF_ITERATIONS;
    this.pqcActive = true;
    this.pqPublicKeyHex = quantum.pqPublicKeyHex;
    this.algorithm = quantum.algorithm;
    this.fingerprint = await this.computeFingerprint(saltB64, verifier.ct);
    return true;
  }

  async unlock(passphrase) {
    const status = await this.getStatus();
    if (!status.initialized || !status.meta) {
      throw new Error('Vault is not initialized yet');
    }
    const { salt, verifier_iv, verifier_ct, kdf_iterations } = status.meta;
    const rawPqc = status.meta.pqc_meta || status.meta.pqcMeta;
    let pqcMeta = null;
    if (rawPqc) {
      try {
        pqcMeta = typeof rawPqc === 'string' ? JSON.parse(rawPqc) : rawPqc;
      } catch {
        pqcMeta = null;
      }
    }

    if (pqcMeta?.pqCipherText && pqcMeta?.pqSkCt && pqcMeta?.pqSkIv) {
      try {
        const iters = kdf_iterations || KDF_ITERATIONS;
        const { classicalBits, wrappingKey } = await this.deriveHybridParts(passphrase, salt, iters);
        const skObj = await this.decryptJson(pqcMeta.pqSkIv, pqcMeta.pqSkCt, wrappingKey);
        const pq = await loadMlKem768();
        const sharedSecret = pq.decapsulate(b64ToBuf(pqcMeta.pqCipherText), b64ToBuf(skObj.sk));

        const hybridMaterial = new Uint8Array(classicalBits.length + sharedSecret.length);
        hybridMaterial.set(classicalBits, 0);
        hybridMaterial.set(sharedSecret, classicalBits.length);
        const digest = await crypto.subtle.digest('SHA-256', hybridMaterial);
        const hybridKey = await crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, [
          'encrypt',
          'decrypt',
        ]);
        const payload = await this.decryptJson(verifier_iv, verifier_ct, hybridKey);
        if (payload.check !== VERIFIER_PLAINTEXT) {
          throw new Error('Invalid verifier');
        }
        this.key = hybridKey;
        this.saltB64 = salt;
        this.iterations = iters;
        this.pqcActive = true;
        this.pqPublicKeyHex = pqcMeta.pqPublicKeyHex || '';
        this.algorithm = pqcMeta.algorithm || 'Hybrid ML-KEM-768 + AES-256-GCM';
        this.fingerprint = await this.computeFingerprint(salt, verifier_ct);
        return true;
      } catch {
        throw new Error('Incorrect master passphrase');
      }
    }

    // Legacy AES-256-GCM vault: unlock & transparently upgrade in-place to Hybrid ML-KEM-768 + AES-256-GCM
    const legacyIters = kdf_iterations || LEGACY_KDF_ITERATIONS;
    const legacyKey = await this.deriveKey(passphrase, salt, legacyIters);
    try {
      const payload = await this.decryptJson(verifier_iv, verifier_ct, legacyKey);
      if (payload.check !== VERIFIER_PLAINTEXT) {
        throw new Error('Invalid verifier');
      }
    } catch {
      throw new Error('Incorrect master passphrase');
    }

    this.key = legacyKey;
    this.saltB64 = salt;
    this.iterations = legacyIters;
    this.pqcActive = false;
    this.pqPublicKeyHex = '';
    this.algorithm = 'AES-256-GCM';
    this.fingerprint = await this.computeFingerprint(salt, verifier_ct);

    try {
      await this.rotatePassphrase(passphrase);
    } catch {
      // Remain unlocked in legacy mode if upgrade is deferred
    }
    return true;
  }

  async saveRecord(collection, id, data, parentId = null, createdAt = null) {
    const useBackend = await this.detectBackend();
    const encrypted = await this.encryptJson(data);
    const now = new Date().toISOString();

    if (useBackend) {
      const res = await fetch('./api/records', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id,
          collection,
          parentId,
          iv: encrypted.iv,
          ct: encrypted.ct,
          createdAt,
        }),
      });
      if (!res.ok) throw new Error(`Failed to save encrypted ${collection} record`);
      return res.json();
    }

    const existing = await idbGet('records', id);
    await idbPut('records', {
      id,
      collection,
      parent_id: parentId,
      iv: encrypted.iv,
      ct: encrypted.ct,
      created_at: existing?.created_at || createdAt || now,
      updated_at: now,
    });
    return { ok: true, id, updatedAt: now };
  }

  async loadCollection(collection, parentId = null) {
    const useBackend = await this.detectBackend();
    let records = [];

    if (useBackend) {
      const params = new URLSearchParams();
      if (collection) params.set('collection', collection);
      if (parentId) params.set('parentId', parentId);
      const res = await fetch(`./api/records?${params.toString()}`);
      if (!res.ok) throw new Error(`Failed to load ${collection}`);
      const json = await res.json();
      records = json.records || [];
    } else {
      const all = await idbGetAll('records');
      records = all.filter((r) => {
        if (collection && r.collection !== collection) return false;
        if (parentId && r.parent_id !== parentId) return false;
        return true;
      });
      if (collection && parentId) {
        records.sort((a, b) => (a.created_at || '').localeCompare(b.created_at || ''));
      } else {
        records.sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));
      }
    }

    const items = [];
    for (const rec of records) {
      try {
        const data = await this.decryptJson(rec.iv, rec.ct);
        items.push({
          id: rec.id,
          collection: rec.collection,
          parentId: rec.parent_id,
          createdAt: rec.created_at,
          updatedAt: rec.updated_at,
          data,
        });
      } catch {
        // Skip unreadable record if corrupted
      }
    }
    return items;
  }

  async loadRawRecords() {
    const useBackend = await this.detectBackend();
    if (useBackend) {
      const res = await fetch('./api/records');
      if (!res.ok) throw new Error('Failed to load encrypted records');
      return res.json();
    }
    const records = await idbGetAll('records');
    records.sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));
    return { records };
  }

  async deleteRecord(id) {
    const useBackend = await this.detectBackend();
    if (useBackend) {
      const res = await fetch(`./api/records/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Failed to delete encrypted record');
      return res.json();
    }

    const all = await idbGetAll('records');
    for (const rec of all) {
      if (rec.id === id || rec.parent_id === id) {
        await idbDelete('records', rec.id);
      }
    }
    return { ok: true, deleted: id };
  }

  async rotatePassphrase(newPassphrase) {
    if (!this.isUnlocked()) throw new Error('Unlock vault before rotating passphrase');
    const useBackend = await this.detectBackend();
    const { records } = await this.loadRawRecords();
    const decryptedList = [];
    for (const rec of records) {
      const data = await this.decryptJson(rec.iv, rec.ct, this.key);
      decryptedList.push({ id: rec.id, rec, data });
    }

    const newSalt = bufToB64(crypto.getRandomValues(new Uint8Array(16)));
    const quantum = await initializeQuantumVault(newPassphrase, newSalt);
    const newKey = quantum.hybridAesKey;
    const newVerifier = await this.encryptJson({ check: VERIFIER_PLAINTEXT }, newKey);

    const reEncrypted = [];
    for (const item of decryptedList) {
      const encItem = await this.encryptJson(item.data, newKey);
      reEncrypted.push({ id: item.id, iv: encItem.iv, ct: encItem.ct, raw: item.rec });
    }

    if (useBackend) {
      const res = await fetch('./api/vault/rotate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          meta: {
            salt: newSalt,
            verifierIv: newVerifier.iv,
            verifierCt: newVerifier.ct,
            iterations: KDF_ITERATIONS,
            pqcMeta: quantum.pqcMeta,
          },
          records: reEncrypted.map((r) => ({ id: r.id, iv: r.iv, ct: r.ct })),
        }),
      });
      if (!res.ok) throw new Error('Failed to rotate vault passphrase');
    } else {
      const now = new Date().toISOString();
      const oldMeta = await idbGet('meta', 1);
      await idbPut('meta', {
        id: 1,
        salt: newSalt,
        verifier_iv: newVerifier.iv,
        verifier_ct: newVerifier.ct,
        kdf_iterations: KDF_ITERATIONS,
        pqc_meta: quantum.pqcMeta,
        created_at: oldMeta?.created_at || now,
        updated_at: now,
      });
      for (const item of reEncrypted) {
        await idbPut('records', {
          ...item.raw,
          iv: item.iv,
          ct: item.ct,
          updated_at: now,
        });
      }
    }

    this.key = newKey;
    this.saltB64 = newSalt;
    this.iterations = KDF_ITERATIONS;
    this.pqcActive = true;
    this.pqPublicKeyHex = quantum.pqPublicKeyHex;
    this.algorithm = quantum.algorithm;
    this.fingerprint = await this.computeFingerprint(newSalt, newVerifier.ct);
    return reEncrypted.length;
  }

  async exportBackup() {
    const useBackend = await this.detectBackend();
    let data;
    if (useBackend) {
      const res = await fetch('./api/export');
      if (!res.ok) throw new Error('Export failed');
      data = await res.json();
    } else {
      const vaultMeta = await idbGet('meta', 1);
      const records = await idbGetAll('records');
      data = {
        app: 'AVIGNA_ENCRYPTED_BACKUP',
        version: 1,
        exportedAt: new Date().toISOString(),
        vault: vaultMeta,
        records,
      };
    }

    const canonicalBytes = enc.encode(JSON.stringify({ vault: data.vault, records: data.records }));
    const hashBuf = await crypto.subtle.digest('SHA-256', canonicalBytes);
    const integrityHash = Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    const dsa = await loadMlDsa65();
    const dsaKeys = dsa.keygen();
    const sigBytes = dsa.sign(dsaKeys.secretKey, canonicalBytes);

    data.securityMetadata = {
      encryption: 'ML-KEM-768 + AES-256-GCM',
      signatureAlgorithm: 'ML-DSA-65',
      integrityHash: `sha256:${integrityHash}`,
      signature: bufToB64(sigBytes),
      publicKey: bufToB64(dsaKeys.publicKey),
      signedAt: new Date().toISOString(),
    };
    return data;
  }

  async importBackup(json) {
    const useBackend = await this.detectBackend();
    if (!json || !json.vault) throw new Error('Invalid backup format');
    if (useBackend) {
      const res = await fetch('./api/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(json),
      });
      if (!res.ok) throw new Error('Import failed');
      return res.json();
    }
    await idbClearAll();
    await idbPut('meta', { id: 1, ...json.vault });
    for (const rec of json.records || []) {
      await idbPut('records', rec);
    }
    return { ok: true, imported: (json.records || []).length };
  }

  async resetVault() {
    const useBackend = await this.detectBackend();
    if (useBackend) {
      const res = await fetch('./api/vault/reset', { method: 'POST' });
      if (!res.ok) throw new Error('Failed to reset vault');
    } else {
      await idbClearAll();
    }
    this.lock();
  }
}

export function uid(prefix = 'rec') {
  const rand = crypto.getRandomValues(new Uint8Array(6));
  const hex = Array.from(rand).map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${Date.now()}_${hex}`;
}
