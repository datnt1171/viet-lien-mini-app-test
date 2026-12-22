import React from "react";
import { Route } from "react-router-dom";
import { AnimationRoutes, ZMPRouter } from "zmp-ui";

import { GuidelinesPage } from "./Guidelines";
import { HomePage } from "./Home";
import { InformationGuidePage } from "./InformationGuide";
import { CreateScheduleAppointmentPage } from "./CreateScheduleAppointment";
import { AppointmentScheduleResultPage } from "./AppointmentScheduleResult";
import { SearchPage } from "./Search";
import { ProfilePage } from "./Profile";
import {
    CreateDailyReportPage,
    DailyReportFormPage,
    DailyReportDetailPage,
} from "./DailyReport";
import { DashboardPage } from "./Dashboard";

const Routes: React.FC = () => (
    <ZMPRouter>
        <AnimationRoutes>
            <Route path="/" element={<HomePage />} />
            <Route path="/guidelines" element={<GuidelinesPage />} />

            <Route path="/create-daily-report" element={<CreateDailyReportPage />} />       {/* landing */}
            <Route path="/create-daily-report/new" element={<DailyReportFormPage />} />    {/* new form */}
            <Route path="/edit-daily-report/:id" element={<DailyReportFormPage />} />      {/* edit */}
            <Route path="/reports/:id" element={<DailyReportDetailPage />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route
                path="/create-schedule-appointment"
                element={<CreateScheduleAppointmentPage />}
            />
            <Route
                path="/schedule-appointment-result"
                element={<AppointmentScheduleResultPage />}
            />
            <Route
                path="/information-guide"
                element={<InformationGuidePage />}
            />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/profile" element={<ProfilePage />} />
        </AnimationRoutes>
    </ZMPRouter>
);

export default Routes;
