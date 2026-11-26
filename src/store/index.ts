import { create } from "zustand";
import { devtools } from "zustand/middleware";
import createAppStore, { AppSlice } from "./appSlice";
import createAuthStore, { AuthSlice } from "./authSlice";
import createBpmAuthSlice, { BpmAuthSlice } from "./bpmAuthSlice";
import createFeedbackSlide, { FeedbackSlice } from "./feedbackSlice";
import createInformationGuideSlide, {
    InformationGuideSlice,
} from "./informationGuideSlice";
import createOrganizationSlide, {
    OrganizationSlice,
} from "./organizationSlice";
import createOvertimeSlice, { OvertimeSlice } from "./overtimeSlice";
import createScheduleSlide, { ScheduleSlice } from "./scheduleSlice";
import createProfileSlice, { ProfileSlice } from "./profileSlice";

type State = AppSlice &
    AuthSlice &
    BpmAuthSlice &
    FeedbackSlice &
    InformationGuideSlice &
    OrganizationSlice &
    OvertimeSlice &
    ScheduleSlice &
    ProfileSlice;

export const useStore = create<State>()(
    devtools((...a) => ({
        ...createAppStore(...a),
        ...createAuthStore(...a),
        ...createBpmAuthSlice(...a),
        ...createFeedbackSlide(...a),
        ...createInformationGuideSlide(...a),
        ...createOrganizationSlide(...a),
        ...createOvertimeSlice(...a),
        ...createScheduleSlide(...a),
        ...createProfileSlice(...a),
    })),
);
