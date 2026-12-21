export const PORTAL_ACCESS_CODE = (import.meta.env.VITE_PORTAL_ACCESS_CODE || 'AXON2026').trim();
export const PORTAL_ACCESS_STORAGE_KEY = 'axon_portal_unlocked';

export function isPortalUnlocked() {
  try {
    if (localStorage.getItem(PORTAL_ACCESS_STORAGE_KEY) === 'true') return true;
    if (localStorage.getItem('axon_qr_preferred_store')) return true;
    if (localStorage.getItem('ecommerce_current_customer')) return true;
    return false;
  } catch {
    return false;
  }
}

export function unlockPortalWithCode(code) {
  const normalized = String(code || '').trim().toUpperCase();
  if (!normalized || normalized !== PORTAL_ACCESS_CODE.toUpperCase()) {
    return false;
  }
  try {
    localStorage.setItem(PORTAL_ACCESS_STORAGE_KEY, 'true');
  } catch {}
  return true;
}

export function lockPortalAccess() {
  try {
    localStorage.removeItem(PORTAL_ACCESS_STORAGE_KEY);
  } catch {}
}

