import React from "react";

export const MedicineBottleSvg: React.FC = () => {
  return (
    <svg
      className="bottle-svg"
      viewBox="0 0 260 400"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Transparent glass medicine bottle with sage capsules and minimalist Magani label"
    >
      <defs>
        <linearGradient id="glassBody" x1="48" y1="90" x2="212" y2="375" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.62" />
          <stop offset="35%" stopColor="#E6EFE2" stopOpacity="0.28" />
          <stop offset="75%" stopColor="#9DB295" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#7A9172" stopOpacity="0.48" />
        </linearGradient>
        <linearGradient id="glassRim" x1="70" y1="60" x2="190" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.8" />
          <stop offset="50%" stopColor="#D7E2D2" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.7" />
        </linearGradient>
        <linearGradient id="capGrad" x1="82" y1="20" x2="178" y2="68" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="65%" stopColor="#F1EFE9" />
          <stop offset="100%" stopColor="#DEDAD0" />
        </linearGradient>
        <linearGradient id="capOlive" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#46543E" />
          <stop offset="100%" stopColor="#283522" />
        </linearGradient>
        <filter id="softShadow" x="30" y="340" width="200" height="45" filterUnits="userSpaceOnUse">
          <feGaussianBlur stdDeviation="8" />
        </filter>
      </defs>

      {/* Contact shadow */}
      <ellipse cx="130" cy="364" rx="70" ry="12" fill="#5D7054" fillOpacity="0.32" filter="url(#softShadow)" />

      {/* Bottle outer silhouette */}
      <path
        d="M88 68H172V92C172 104 206 116 206 146V334C206 352 192 364 172 364H88C68 364 54 352 54 334V146C54 116 88 104 88 92V68Z"
        fill="url(#glassBody)"
        stroke="#FFFFFF"
        strokeOpacity="0.65"
        strokeWidth="1.5"
      />

      {/* Capsules inside bottom & top of bottle */}
      <g opacity="0.92">
        <rect x="74" y="138" width="24" height="46" rx="12" transform="rotate(-18 74 138)" fill="#E9EFE5" stroke="#B7C8B0" strokeWidth="1" />
        <rect x="112" y="130" width="24" height="46" rx="12" transform="rotate(14 112 130)" fill="#516149" />
        <rect x="150" y="142" width="24" height="46" rx="12" transform="rotate(24 150 142)" fill="#F7F6F2" stroke="#C5D2BF" strokeWidth="1" />
        <rect x="86" y="168" width="24" height="46" rx="12" transform="rotate(32 86 168)" fill="#6B7E62" />
        <rect x="132" y="162" width="24" height="46" rx="12" transform="rotate(-22 132 162)" fill="#DCE6D7" />

        <rect x="68" y="290" width="24" height="46" rx="12" transform="rotate(-12 68 290)" fill="#4B5A43" />
        <rect x="104" y="294" width="24" height="46" rx="12" transform="rotate(20 104 294)" fill="#F6F5F0" stroke="#C5D2BF" strokeWidth="1" />
        <rect x="144" y="286" width="24" height="46" rx="12" transform="rotate(-26 144 286)" fill="#73876A" />
        <rect x="166" y="298" width="22" height="44" rx="11" transform="rotate(12 166 298)" fill="#E4ECE0" />
      </g>

      {/* Minimalist Wraparound Label */}
      <rect x="57" y="190" width="146" height="114" rx="4" fill="#FAF9F5" />
      <rect x="57" y="190" width="146" height="22" fill="#46543E" />
      <text x="70" y="205" fill="#FFFFFF" fontSize="9" fontFamily="Inter, sans-serif" fontWeight="600" letterSpacing="1.6">
        MAGANI SUPPLY
      </text>
      <text x="70" y="232" fill="#1F251B" fontSize="12" fontFamily="Cormorant Garamond, serif" fontWeight="600">
        Essential Pack 14D
      </text>
      <line x1="70" y1="242" x2="152" y2="242" stroke="#D8D4C9" strokeWidth="1" />
      <rect x="70" y="252" width="68" height="4" rx="2" fill="#C2D1BC" />
      <rect x="70" y="262" width="52" height="4" rx="2" fill="#DFD7C8" />
      <rect x="70" y="272" width="60" height="4" rx="2" fill="#DFD7C8" />

      {/* Subtle QR Code on label bottom-right */}
      <g transform="translate(162, 260)" fill="#283522">
        <rect width="26" height="26" rx="2" fill="#F0EFE9" stroke="#283522" strokeWidth="0.8" />
        <rect x="3" y="3" width="7" height="7" />
        <rect x="16" y="3" width="7" height="7" />
        <rect x="3" y="16" width="7" height="7" />
        <rect x="12" y="12" width="4" height="4" />
        <rect x="18" y="16" width="5" height="3" />
        <rect x="13" y="19" width="4" height="4" />
      </g>

      {/* Glass vertical specular highlights */}
      <rect x="66" y="132" width="10" height="210" rx="5" fill="#FFFFFF" fillOpacity="0.34" />
      <rect x="188" y="138" width="6" height="196" rx="3" fill="#FFFFFF" fillOpacity="0.22" />

      {/* Bottle neck ring */}
      <rect x="85" y="66" width="90" height="10" rx="4" fill="url(#glassRim)" />

      {/* White screw cap */}
      <rect x="82" y="26" width="96" height="42" rx="8" fill="url(#capGrad)" stroke="#D9D5CA" strokeWidth="1" />
      <g stroke="#E1DDD2" strokeWidth="1.2">
        <line x1="94" y1="30" x2="94" y2="64" />
        <line x1="106" y1="30" x2="106" y2="64" />
        <line x1="118" y1="30" x2="118" y2="64" />
        <line x1="130" y1="30" x2="130" y2="64" />
        <line x1="142" y1="30" x2="142" y2="64" />
        <line x1="154" y1="30" x2="154" y2="64" />
        <line x1="166" y1="30" x2="166" y2="64" />
      </g>
      <rect x="82" y="26" width="96" height="7" rx="3.5" fill="#FFFFFF" fillOpacity="0.85" />
    </svg>
  );
};
