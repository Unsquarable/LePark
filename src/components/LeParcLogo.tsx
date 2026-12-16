import React from 'react';

interface LeParcLogoProps {
  /** Height of the wordmark in pixels */
  size?: number;
  /** Ink color (adapts to dark gallery vs white cube) */
  color?: string;
  /** Subtle kinetic shift [0..1] from attention or hover */
  kinetic?: number;
}

/**
 * Modernist optical logotype for "Le ParC/K":
 * Tightly kerned "Le Par" paired with a geometric 'C' fused with a protruding
 * colored 'K' painted in Julio Le Parc's pure unmixed pigments.
 */
export const LeParcLogo: React.FC<LeParcLogoProps> = ({
  size = 26,
  color = 'currentColor',
  kinetic = 0,
}) => {
  const aspect = 120 / 38;
  const width = Math.round(size * aspect);
  const shift = kinetic * 1.4;

  return (
    <svg
      width={width}
      height={size}
      viewBox="0 0 120 38"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Le ParC/K"
      style={{ display: 'block', overflow: 'visible' }}
    >
      {/* "Le Par" tightly kerned to meet the optical C/K glyph */}
      <text
        x="0"
        y="30"
        fill={color}
        fontFamily="'Space Grotesk', -apple-system, sans-serif"
        fontWeight="500"
        fontSize="30"
        letterSpacing="-0.03em"
      >
        Le Par
      </text>

      {/* Optical C/K glyph: crisp C arc + protruding colored K spine & diagonal mirror arms */}
      <g transform="translate(88, 8.5)">
        {/* Protruding K vertical spine (sticks out cleanly above and below the C curve) */}
        <line
          x1="2.4"
          y1="-1.4"
          x2="2.4"
          y2="23.8"
          stroke="#E61E25"
          strokeWidth="2.9"
          strokeLinecap="square"
        />
        {/* Crisp outer C arc */}
        <path
          d="M 22 3.2 C 18 0.2 10.5 0 6 3.2 C 2.6 5.6 2.4 9.0 2.4 11.2 C 2.4 13.4 2.6 16.8 6 19.2 C 10.5 22.4 18 22.2 22 19.2"
          stroke={color}
          strokeWidth="2.9"
          strokeLinecap="square"
          fill="none"
        />
        {/* Upper diagonal K mirror arm in pure Le Parc Yellow */}
        <line
          x1={4.4 + shift * 0.35}
          y1="11.2"
          x2={21.2 + shift}
          y2="2.8"
          stroke="#FFE600"
          strokeWidth="2.6"
          strokeLinecap="square"
        />
        {/* Lower diagonal K mirror arm in pure Le Parc Cyan-Blue */}
        <line
          x1={4.4 + shift * 0.35}
          y1="11.2"
          x2={21.2 + shift}
          y2="19.6"
          stroke="#0086C9"
          strokeWidth="2.6"
          strokeLinecap="square"
        />
        {/* Crisp optical pivot where the C/K arms meet */}
        <circle
          cx={4.4 + shift * 0.35}
          cy="11.2"
          r="1.9"
          fill="#FFE600"
          opacity={0.9 + kinetic * 0.1}
        />
      </g>
    </svg>
  );
};
