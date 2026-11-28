import React from "react";

export const JohnPortraitSvg: React.FC = () => {
  return (
    <svg
      className="impact-portrait"
      viewBox="0 0 400 500"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Health Worker John M. in a rural Kenyan dispensary"
    >
      <defs>
        <linearGradient id="clinicBg" x1="0" y1="0" x2="400" y2="500" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6B7564" />
          <stop offset="55%" stopColor="#465041" />
          <stop offset="100%" stopColor="#262D22" />
        </linearGradient>
        <linearGradient id="skinTone" x1="160" y1="115" x2="245" y2="255" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7C4E35" />
          <stop offset="100%" stopColor="#5B3623" />
        </linearGradient>
        <linearGradient id="coatGrad" x1="90" y1="265" x2="310" y2="480" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F5F4EF" />
          <stop offset="100%" stopColor="#DCDAD2" />
        </linearGradient>
      </defs>

      {/* Softly blurred clinic shelves background */}
      <rect width="400" height="500" fill="url(#clinicBg)" />
      <g opacity="0.22">
        <rect x="28" y="60" width="90" height="14" rx="3" fill="#E9E7DF" />
        <rect x="34" y="28" width="22" height="32" rx="3" fill="#C2D1BC" />
        <rect x="64" y="34" width="18" height="26" rx="3" fill="#FFFFFF" />
        <rect x="90" y="24" width="20" height="36" rx="3" fill="#DFD7C8" />

        <rect x="282" y="72" width="92" height="14" rx="3" fill="#E9E7DF" />
        <rect x="290" y="40" width="24" height="32" rx="3" fill="#FFFFFF" />
        <rect x="324" y="44" width="20" height="28" rx="3" fill="#C2D1BC" />

        <rect x="24" y="160" width="84" height="12" rx="3" fill="#E9E7DF" />
        <rect x="292" y="168" width="86" height="12" rx="3" fill="#E9E7DF" />
      </g>

      {/* Neck & Shoulders / White Medical Coat */}
      <path d="M174 234H226V282H174V234Z" fill="#5D3824" />
      <path
        d="M66 500C72 372 104 282 162 266L200 326L238 266C296 282 328 372 334 500H66Z"
        fill="url(#coatGrad)"
      />
      {/* Shirt underneath */}
      <path d="M164 268L200 342L236 268L220 260H180L164 268Z" fill="#3B4B34" />
      {/* Coat lapels */}
      <path d="M162 266L194 342L152 346L142 292L162 266Z" fill="#FFFFFF" />
      <path d="M238 266L206 342L248 346L258 292L238 266Z" fill="#FFFFFF" />

      {/* Stethoscope accent */}
      <path
        d="M148 280C138 336 164 388 200 388C236 388 262 336 252 280"
        stroke="#222A1E"
        strokeWidth="6"
        strokeLinecap="round"
        fill="none"
      />
      <circle cx="200" cy="396" r="10" fill="#B9C2B3" stroke="#222A1E" strokeWidth="3" />

      {/* Head & Facial Features */}
      <ellipse cx="200" cy="176" rx="54" ry="66" fill="url(#skinTone)" />
      {/* Hair */}
      <path
        d="M146 164C146 118 168 96 200 96C232 96 254 118 254 164C246 138 228 126 200 126C172 126 154 138 146 164Z"
        fill="#221915"
      />
      {/* Ears */}
      <ellipse cx="145" cy="180" rx="8" ry="14" fill="#683E28" />
      <ellipse cx="255" cy="180" rx="8" ry="14" fill="#683E28" />
      {/* Eyes & Smile */}
      <circle cx="180" cy="172" r="4" fill="#1D1410" />
      <circle cx="220" cy="172" r="4" fill="#1D1410" />
      <path d="M170 160C176 156 184 156 190 159" stroke="#241914" strokeWidth="3" strokeLinecap="round" />
      <path d="M210 159C216 156 224 156 230 160" stroke="#241914" strokeWidth="3" strokeLinecap="round" />
      <path d="M182 204C192 216 208 216 218 204" stroke="#F4F2EC" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
};
