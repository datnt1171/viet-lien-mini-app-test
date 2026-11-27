import {
    getUserInfo,
    getAccessToken,
    followOA,
    openWebview,
    openMediaPicker,
    saveImageToGallery,
    getPhoneNumber,
    nativeStorage,
} from "zmp-sdk";
import { User } from "@dts";
import { ImageType } from "zmp-ui/image-viewer";

export const getZaloUserInfo = async (): Promise<User> => {
    try {
        const user = await getUserInfo({ avatarType: "normal" });
        const { userInfo } = user;
        return Promise.resolve(userInfo);
    } catch (err) {
        return Promise.reject(err);
    }
};

export const getToken = async (): Promise<string> => {
    try {
        // "ACCESS_TOKEN" for development, remove it before deploy
        const token = (await getAccessToken({})) || "ACCESS_TOKEN";
        return Promise.resolve(token);
    } catch (err) {
        return Promise.reject(err);
    }
};

export const followOfficialAccount = async ({
    id,
}: {
    id: string;
}): Promise<void> => {
    try {
        await followOA({ id });
        return Promise.resolve();
    } catch (err) {
        return Promise.reject(err);
    }
};

export const openWebView = async (link: string): Promise<void> => {
    try {
        await openWebview({ url: link });
        return Promise.resolve();
    } catch (err) {
        throw err;
    }
};

export const saveImage = async (img: string): Promise<void> => {
    try {
        await saveImageToGallery({ imageBase64Data: img });
        return Promise.resolve();
    } catch (err) {
        throw err;
    }
};

export interface PickImageParams {
    maxItemSize?: number;
    maxSelectItem?: number;
    serverUploadUrl: string;
}

export interface UploadImageResponse {
    domain: string;
    images: string[];
}

export const pickImages = async (
    params: PickImageParams,
): Promise<(ImageType & { name: string })[]> => {
    try {
        const res = await openMediaPicker({
            type: "photo",
            maxItemSize: params.maxItemSize || 1024 * 1024,
            maxSelectItem: params.maxSelectItem || 1,
            serverUploadUrl: params.serverUploadUrl,
        });
        const { data } = res;
        const raw = Array.isArray(data) ? data[0] : data;
        const result = JSON.parse(raw);
        const { domain, images } = result.data as UploadImageResponse;
        const uploadedImgUrls = images.map(img => ({
            src: domain + img,
            name: img,
        }));
        return uploadedImgUrls;
    } catch (err) {
        return Promise.reject(err);
    }
};


export const getPhoneToken = async (): Promise<string> => {
    const res = await getPhoneNumber({});
    if (!res?.token) throw new Error("PHONE_TOKEN_MISSING");
    return res.token;
};

/* ---- small key/value store on zmp nativeStorage (in-memory if the SDK call fails) ---- */
const memoryStore = new Map<string, string>();

const kvGet = (key: string): string | null => {
    try {
        const v = nativeStorage.getItem(key);
        if (v !== undefined && v !== null && v !== "") return String(v);
    } catch {
        /* fall through to memory */
    }
    return memoryStore.get(key) ?? null;
};
const kvSet = (key: string, value: string): void => {
    memoryStore.set(key, value);
    try {
        nativeStorage.setItem(key, value);
    } catch {
        /* kept in memory for this session only */
    }
};
const kvRemove = (key: string): void => {
    memoryStore.delete(key);
    try {
        nativeStorage.removeItem(key);
    } catch {
        /* ignore */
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