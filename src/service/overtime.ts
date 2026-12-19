/**
 * Single import point for the slices. VITE_USE_MOCK=true -> mock, anything else -> real API.
 */
import * as mock from "./overtime.mock";
import * as real from "./overtime.real";

const useMock = import.meta.env.VITE_USE_MOCK === "true";

export const zaloAuth: typeof real.zaloAuth = useMock ? mock.zaloAuth : real.zaloAuth;
export const getMe: typeof real.getMe = useMock ? mock.getMe : real.getMe;
export const getOvertimeOptions: typeof real.getOvertimeOptions = useMock
    ? mock.getOvertimeOptions
    : real.getOvertimeOptions;
export const submitOvertime: typeof real.submitOvertime = useMock ? mock.submitOvertime : real.submitOvertime;
export const getMySubmissions: typeof real.getMySubmissions = useMock
    ? mock.getMySubmissions
    : real.getMySubmissions;
export const getSubmissionDetail: typeof real.getSubmissionDetail = useMock
    ? mock.getSubmissionDetail
    : real.getSubmissionDetail;
export const pickAndUploadAttachment: typeof real.pickAndUploadAttachment = useMock
    ? mock.pickAndUploadAttachment
    : real.pickAndUploadAttachment;
export const getSupersetLink: typeof real.getSupersetLink = useMock ? mock.getSupersetLink : real.getSupersetLink;
export const getOvertimeStatus: typeof real.getOvertimeStatus = useMock
    ? mock.getOvertimeStatus
    : real.getOvertimeStatus;