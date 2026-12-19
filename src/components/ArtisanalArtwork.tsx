import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useBranding } from '../lib/branding';
import type { SvgArtKey } from '../shared/catalog';

export function KalaKartLotusLogo({
  className = 'w-8 h-8',
  overrideLogoUrl,
  overrideName,
}: {
  className?: string;
  overrideLogoUrl?: string | null;
  overrideName?: string;
}) {
  const { branding } = useBranding();
  const activeLogoUrl =
    overrideLogoUrl !== undefined ? overrideLogoUrl || '' : branding.logoUrl;
  const activeName = overrideName ?? branding.companyName;
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [activeLogoUrl]);

  if (activeLogoUrl && !imgFailed) {
    return (
      <img
        src={activeLogoUrl}
        alt={activeName}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${className} object-contain rounded-lg`}
      />
    );
  }

  return (
    <svg
      viewBox="0 0 64 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M32 4C27 12 25 22 32 34C39 22 37 12 32 4Z"
        stroke="#E6A82E"
        strokeWidth="2.4"
        fill="#E6A82E"
        fillOpacity="0.16"
        strokeLinejoin="round"
      />
      <path
        d="M21 10C18 18 20 27 30 34C25 25 25 16 21 10Z"
        stroke="#E6A82E"
        strokeWidth="2.2"
        fill="#E6A82E"
        fillOpacity="0.12"
        strokeLinejoin="round"
      />
      <path
        d="M43 10C46 18 44 27 34 34C39 25 39 16 43 10Z"
        stroke="#E6A82E"
        strokeWidth="2.2"
        fill="#E6A82E"
        fillOpacity="0.12"
        strokeLinejoin="round"
      />
      <path
        d="M11 19C12 26 19 32 29 35C22 30 17 24 11 19Z"
        stroke="#E6A82E"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M53 19C52 26 45 32 35 35C42 30 47 24 53 19Z"
        stroke="#E6A82E"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function CraftSvgPlate({
  svgKey,
  className = 'w-full h-full',
}: {
  svgKey: SvgArtKey;
  className?: string;
}) {
  if (svgKey === 'madhubani') {
    return (
      <svg viewBox="0 0 240 240" className={className} xmlns="http://www.w3.org/2000/svg">
        <rect width="240" height="240" fill="#F6EBDC" />
        <rect x="18" y="18" width="204" height="204" rx="8" fill="#FFFDF8" stroke="#4D191B" strokeWidth="6" />
        <rect x="28" y="28" width="184" height="184" fill="none" stroke="#D99B26" strokeWidth="2.5" strokeDasharray="6 4" />
        <path d="M120 185V95" stroke="#4D191B" strokeWidth="5" strokeLinecap="round" />
        <path d="M120 155C92 145 78 122 82 95" stroke="#4D191B" strokeWidth="3.5" fill="none" />
        <path d="M120 155C148 145 162 122 158 95" stroke="#4D191B" strokeWidth="3.5" fill="none" />
        <circle cx="120" cy="76" r="24" fill="#C94A38" stroke="#4D191B" strokeWidth="3" />
        <circle cx="120" cy="76" r="10" fill="#E6A82E" />
        <circle cx="78" cy="88" r="16" fill="#2A6F68" stroke="#4D191B" strokeWidth="2.5" />
        <circle cx="162" cy="88" r="16" fill="#E6A82E" stroke="#4D191B" strokeWidth="2.5" />
        <path d="M72 185C95 170 145 170 168 185" stroke="#2A6F68" strokeWidth="4" fill="none" />
      </svg>
    );
  }

  if (svgKey === 'bag') {
    return (
      <svg viewBox="0 0 240 240" className={className} xmlns="http://www.w3.org/2000/svg">
        <rect width="240" height="240" fill="#F4EAE0" />
        <path d="M88 86C88 55 152 55 152 86" stroke="#6B1A1E" strokeWidth="7" fill="none" strokeLinecap="round" />
        <rect x="52" y="84" width="136" height="114" rx="14" fill="#B83B2E" stroke="#4F1115" strokeWidth="3.5" />
        <rect x="64" y="96" width="112" height="90" rx="8" fill="none" stroke="#E6A82E" strokeWidth="2.5" />
        <polygon points="120,108 142,141 120,174 98,141" fill="#1F4E5F" stroke="#F6EBDC" strokeWidth="2.5" />
        <circle cx="120" cy="141" r="10" fill="#E6A82E" />
        <circle cx="82" cy="141" r="6" fill="#F6EBDC" />
        <circle cx="158" cy="141" r="6" fill="#F6EBDC" />
      </svg>
    );
  }

  if (svgKey === 'textiles') {
    return (
      <svg viewBox="0 0 240 240" className={className} xmlns="http://www.w3.org/2000/svg">
        <rect width="240" height="240" fill="#F5EBDE" />
        <rect x="44" y="54" width="152" height="32" rx="8" fill="#6B1A1E" />
        <rect x="44" y="92" width="152" height="32" rx="8" fill="#D99B26" />
        <rect x="44" y="130" width="152" height="32" rx="8" fill="#2A6F68" />
        <rect x="44" y="168" width="152" height="32" rx="8" fill="#C94A38" />
        <path d="M60 70H180M60 108H180M60 146H180M60 184H180" stroke="#FAF4EC" strokeWidth="2" strokeDasharray="8 6" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 240 240" className={className} xmlns="http://www.w3.org/2000/svg">
      <rect width="240" height="240" fill="#F5EBDE" />
      <circle cx="120" cy="120" r="76" fill="#6B1A1E" stroke="#D99B26" strokeWidth="5" />
      <circle cx="120" cy="120" r="56" fill="none" stroke="#FAF4EC" strokeWidth="2.5" strokeDasharray="6 5" />
      <circle cx="120" cy="120" r="36" fill="#C94A38" stroke="#E6A82E" strokeWidth="3" />
      <circle cx="120" cy="120" r="14" fill="#E6A82E" />
    </svg>
  );
}

export function ProductMedia({
  image,
  svgKey,
  alt,
  className = 'w-full h-full object-cover',
}: {
  image?: string;
  svgKey?: SvgArtKey;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (image && !failed) {
    return (
      <img
        src={image}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={className}
      />
    );
  }

  if (svgKey) {
    return <CraftSvgPlate svgKey={svgKey} className={className} />;
  }

  return (
    <div className="w-full h-full bg-gradient-to-br from-[#F3E9DC] to-[#E9D8C4] flex flex-col items-center justify-center p-4 text-center">
      <Sparkles className="w-7 h-7 text-[#6B1A1E]/70 mb-2" />
      <span className="text-xs font-medium text-[#5A423B] line-clamp-2">{alt}</span>
    </div>
  );
}

export function DeliveryTruckIllustration() {
  return (
    <svg
      viewBox="0 0 320 130"
      className="w-full max-w-[280px] mx-auto"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Subtle heritage skyline */}
      <path
        d="M25 104V72H45V56L55 46L65 56V72H82V104M195 104V68C195 54 208 42 220 34C232 42 245 54 245 68V104M260 104V75H285V104"
        stroke="#E6D8C7"
        strokeWidth="2"
        fill="#F4EADF"
      />
      {/* Speed lines */}
      <line x1="42" y1="54" x2="92" y2="54" stroke="#E6A82E" strokeWidth="3" strokeLinecap="round" />
      <line x1="28" y1="68" x2="88" y2="68" stroke="#E6A82E" strokeWidth="3" strokeLinecap="round" />
      <line x1="56" y1="82" x2="96" y2="82" stroke="#E6A82E" strokeWidth="3" strokeLinecap="round" />
      {/* Truck cargo */}
      <rect x="104" y="42" width="88" height="52" rx="6" fill="#F2AE30" />
      <path d="M192 54H218L232 72V94H192V54Z" fill="#D9911E" />
      <path d="M198 60H214L224 72H198V60Z" fill="#FAF4EC" />
      {/* Wheels */}
      <circle cx="132" cy="98" r="11" fill="#3E2A26" />
      <circle cx="132" cy="98" r="4.5" fill="#FAF4EC" />
      <circle cx="212" cy="98" r="11" fill="#3E2A26" />
      <circle cx="212" cy="98" r="4.5" fill="#FAF4EC" />
      <line x1="20" y1="110" x2="300" y2="110" stroke="#DFCBB5" strokeWidth="2" />
    </svg>
  );
}

export function HeritageTajBackdrop() {
  return (
    <svg
      viewBox="0 0 360 180"
      className="w-full h-auto"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Subtle Taj silhouette */}
      <path
        d="M52 150V82M52 82C52 77 56 77 56 82V150M92 150V96H130V150M130 150V72C130 50 154 32 180 20C206 32 230 50 230 72V150M230 150V96H268V150M304 150V82C304 77 308 77 308 82V150"
        stroke="#DFC199"
        strokeWidth="2"
        fill="#F6E8D5"
      />
      <path d="M164 150V108C164 96 196 96 196 108V150" fill="#EBD3B5" stroke="#D7B285" strokeWidth="1.5" />
      {/* Colorful Folk Border */}
      <rect x="0" y="150" width="360" height="30" fill="#6B1A1E" />
      <path
        d="M0 150C22 135 45 135 60 150C75 135 105 135 120 150C135 135 165 135 180 150C195 135 225 135 240 150C255 135 285 135 300 150C315 135 338 135 360 150"
        fill="#D99B26"
        fillOpacity="0.85"
      />
      <circle cx="30" cy="165" r="7" fill="#2A6F68" stroke="#FAF4EC" strokeWidth="1.5" />
      <circle cx="90" cy="165" r="7" fill="#E6A82E" stroke="#FAF4EC" strokeWidth="1.5" />
      <circle cx="150" cy="165" r="7" fill="#C94A38" stroke="#FAF4EC" strokeWidth="1.5" />
      <circle cx="210" cy="165" r="7" fill="#2A6F68" stroke="#FAF4EC" strokeWidth="1.5" />
      <circle cx="270" cy="165" r="7" fill="#E6A82E" stroke="#FAF4EC" strokeWidth="1.5" />
      <circle cx="330" cy="165" r="7" fill="#C94A38" stroke="#FAF4EC" strokeWidth="1.5" />
    </svg>
  );
}
