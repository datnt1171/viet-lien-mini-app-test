
import React from "react";

const DashboardIcon: React.FC<any> = () => (
    <svg
        width="44"
        height="45"
        viewBox="0 0 44 45"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
    >
        <defs>
            <linearGradient
                id="dashboard_gradient"
                x1="22"
                y1="3"
                x2="22"
                y2="43"
                gradientUnits="userSpaceOnUse"
            >
                <stop stopColor="#8ABEFF" />
                <stop offset="1" stopColor="#0E6AC8" />
            </linearGradient>
        </defs>

        <rect
            x="2"
            y="3"
            width="40"
            height="39"
            rx="5"
            stroke="url(#dashboard_gradient)"
            strokeWidth="2"
        />

        <path
            d="M2 11H42"
            stroke="url(#dashboard_gradient)"
            strokeWidth="2"
        />

        <circle cx="6.5" cy="7" r="1" fill="#0E6AC8" />
        <circle cx="10" cy="7" r="1" fill="#0E6AC8" />
        <circle cx="13.5" cy="7" r="1" fill="#0E6AC8" />

        <rect x="7" y="16" width="7" height="11" rx="1.5"
            fill="url(#dashboard_gradient)" />
        <rect x="17" y="13" width="7" height="14" rx="1.5"
            fill="url(#dashboard_gradient)" />
        <rect x="27" y="9" width="7" height="18" rx="1.5"
            fill="url(#dashboard_gradient)" />

        <path
            d="M7 34L15 29L22 33L34 28"
            stroke="url(#dashboard_gradient)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
        />
        <circle cx="7" cy="34" r="1.5" fill="#0E6AC8" />
        <circle cx="15" cy="29" r="1.5" fill="#0E6AC8" />
        <circle cx="22" cy="33" r="1.5" fill="#0E6AC8" />
        <circle cx="34" cy="28" r="1.5" fill="#0E6AC8" />
    </svg>
);

export default DashboardIcon;
