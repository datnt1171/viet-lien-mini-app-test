import type { AuthFailureStatus, MeResponse } from "@dts/overtime";
import { ApiError } from "@service/api-error";
import { getMe, zaloAuth } from "@service/overtime";
import { clearJwt, getPhoneToken, getToken, loadJwt, saveJwt } from "@service/zalo";
import { StateCreator } from "zustand";

/** Zalo SDK rejects with plain {code, message} objects, not Error instances. */
const describeError = (e: unknown): string => {
    if (e instanceof Error) return e.message;
    try {
        return JSON.stringify(e);
    } catch {
        return String(e);
    }
};

const FAILURES: AuthFailureStatus[] = [
    "not_found",
    "ambiguous",
    "already_linked",
    "disabled",
    "bpm_user_inactive",
    "invalid_zalo_token",
    "phone_unavailable",
];

export type BpmAuthStatus = "idle" | "loading" | "phone_required" | "ready" | "error" | AuthFailureStatus;

export interface BpmAuthSlice {
    jwt?: string;
    me?: MeResponse;
    bpmAuthStatus: BpmAuthStatus;
    bpmAuthError?: string;
    /** Opens the screen: stored JWT or Zalo login, then loads /me. */
    bootstrapBpm: (phoneToken?: string) => Promise<void>;
    /** Called by the "Share phone number" button. Throws if the user declines. */
    sharePhoneAndLogin: () => Promise<void>;
    /** Runs an API call with the JWT; on 401 logs in again silently and retries once. */
    callBpm: <T>(fn: (jwt: string) => Promise<T>) => Promise<T>;
    logoutBpm: () => void;
}

const bpmAuthSlice: StateCreator<BpmAuthSlice, [], [], BpmAuthSlice> = (set, get) => {
    const establish = async (phoneToken?: string): Promise<MeResponse | "phone_required"> => {
        const stored = phoneToken ? null : loadJwt();
        if (stored && stored.expiresAt - 30_000 > Date.now()) {
            try {
                const me = await getMe(stored.token);
                set({ jwt: stored.token });
                return me;
            } catch (e) {
                if (!(e instanceof ApiError && e.status === 401)) throw e;
                clearJwt(); // rejected by the server: fall through to a fresh login
            }
        }
        const r = await zaloAuth({ access_token: await getToken(), phone_token: phoneToken });
        if (r.status === "phone_required") return "phone_required";
        saveJwt({ token: r.token, expiresAt: Date.now() + r.expires_in * 1000 });
        set({ jwt: r.token });
        return getMe(r.token);
    };

    return {
        bpmAuthStatus: "idle",

        bootstrapBpm: async phoneToken => {
            set({ bpmAuthStatus: "loading", bpmAuthError: undefined });
            try {
                const me = await establish(phoneToken);
                if (me === "phone_required") {
                    set({ bpmAuthStatus: "phone_required" });
                    return;
                }
                set({ me, bpmAuthStatus: "ready" });
            } catch (e) {
                const s = e instanceof ApiError ? (e.body as { status?: string } | undefined)?.status : undefined;
                if (s && FAILURES.includes(s as AuthFailureStatus)) {
                    set({ bpmAuthStatus: s as AuthFailureStatus });
                } else {
                    console.error("bpm bootstrap failed", e);
                    set({ bpmAuthStatus: "error", bpmAuthError: describeError(e) });
                }
            }
        },

        sharePhoneAndLogin: async () => {
            const phoneToken = await getPhoneToken(); // rejects when the user declines
            await get().bootstrapBpm(phoneToken);
        },

        callBpm: async <T,>(fn: (jwt: string) => Promise<T>): Promise<T> => {
            try {
                const jwt = get().jwt;
                if (!jwt) throw new ApiError(401, {});
                return await fn(jwt);
            } catch (e) {
                if (!(e instanceof ApiError && e.status === 401)) throw e;
                clearJwt();
                const r = await zaloAuth({ access_token: await getToken() });
                if (r.status !== "ok") {
                    set({ bpmAuthStatus: "phone_required" });
                    throw e;
                }
                saveJwt({ token: r.token, expiresAt: Date.now() + r.expires_in * 1000 });
                set({ jwt: r.token });
                return fn(r.token);
            }
        },

        logoutBpm: () => {
            clearJwt();
            set({ jwt: undefined, me: undefined, bpmAuthStatus: "idle" });
        },
    };
};

export default bpmAuthSlice;