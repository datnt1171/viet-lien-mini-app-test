/**
 * MERGE INTO src/services/zalo.ts
 * - add to the existing import: getPhoneNumber, nativeStorage
 *   import { getUserInfo, getAccessToken, followOA, openWebview, openMediaPicker,
 *            saveImageToGallery, getPhoneNumber, nativeStorage } from "zmp-sdk";
 * - paste everything below at the end of the file
 */

/** User taps a button -> Zalo asks for permission -> returns a token Django exchanges for the number. */
export const getPhoneToken = async (): Promise<string> => {
    const res = await getPhoneNumber({});
    if (!res?.token) throw new Error("PHONE_TOKEN_MISSING");
    return res.token;
};

/* ---- small key/value store: zmp nativeStorage, falling back to localStorage ---- */
const kvGet = (key: string): string | null => {
    try {
        const v = nativeStorage.getItem(key);
        return v === undefined || v === null || v === "" ? null : String(v);
    } catch {
        try {
            return window.localStorage.getItem(key);
        } catch {
            return null;
        }
    }
};
const kvSet = (key: string, value: string): void => {
    try {
        nativeStorage.setItem(key, value);
    } catch {
        try {
            window.localStorage.setItem(key, value);
        } catch {
            /* best effort */
        }
    }
};
const kvRemove = (key: string): void => {
    try {
        nativeStorage.removeItem(key);
    } catch {
        try {
            window.localStorage.removeItem(key);
        } catch {
            /* best effort */
        }
    }
};

/** Pass to <CreateDailyReportForm draftStorage={draftStorage} /> */
export const draftStorage = { get: kvGet, set: kvSet, remove: kvRemove };

/* ---- platform JWT issued by /api/zalo_bpm/auth ---- */
const JWT_KEY = "bpm-jwt";
export interface StoredJwt {
    token: string;
    expiresAt: number; // ms since epoch
}
export const loadJwt = (): StoredJwt | null => {
    try {
        const raw = kvGet(JWT_KEY);
        return raw ? (JSON.parse(raw) as StoredJwt) : null;
    } catch {
        return null;
    }
};
export const saveJwt = (jwt: StoredJwt): void => kvSet(JWT_KEY, JSON.stringify(jwt));
export const clearJwt = (): void => kvRemove(JWT_KEY);
