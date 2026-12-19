export const BASE_URL = import.meta.env.VITE_BASE_URL;
export const MINI_APP_ID =
    window.APP_ID || (import.meta.env.VITE_MINI_APP_ID as string);
export const API = {
    GET_ORGANIZATION: "/get_organization_api",
    SEARCH_PROFILES: "/search_profiles_api",
    GET_ARTICLES: "/get_articles_api",
    FEEDBACK: "/feedback_api",
    FEEDBACK_TYPES: "/feedback_types_api",
    INFORMATION_GUIDE: "/information_guide_api",
    UPLOAD_IMAGE: "/upload_image_api",
    CREATE_SCHEDULE: "/create_schedule_api",
    GET_SCHEDULE: "/get_schedule_api",

    ZALO_BPM_AUTH: "/api/zalo_bpm/auth",
    ZALO_BPM_ME: "/api/zalo_bpm/me",
    ZALO_BPM_OPTIONS: "/api/zalo_bpm/overtime/options",
    ZALO_BPM_OVERTIME: "/api/zalo_bpm/overtime",
    ZALO_BPM_UPLOAD_TICKET: "/api/zalo_bpm/attachments/ticket",

    SUPERSET_LINK: "/api/superset/link",
};
export const SEARCH_NOT_FOUND = "Không tìm thấy thông tin";

export const TOTAL_ARTICLES_PER_PAGE = 10;
export const TOTAL_FEEDBACKS_PER_PAGE = 10;
export const TOTAL_INFORMATION_GUIDE_PER_PAGE = 10;

export const SCHEDULE_APPOINTMENT_STATUS = {
    PENDING: "pending",
    REJECTED: "rejected",
    APPROVED: "approved",
};

export const MAX_FEEDBACK_IMAGES = 4;
