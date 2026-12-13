export interface TrackingMapInput {
  trackingCode: string;
  checkpointStage: string;
  companyOrigin: string;
  hubLocation: string;
  courierName: string;
  productTitle: string;
  recipientName: string;
  recipientPhone: string;
  street: string;
  city: string;
  postalCode: string;
  capturedAt?: string;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function clipText(value: string, maxLen: number): string {
  const cleaned = value.trim().replace(/\s+/g, ' ');
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, Math.max(1, maxLen - 1))}…`;
}

function wrapTwoLines(value: string, lineMax: number): [string, string] {
  const cleaned = value.trim().replace(/\s+/g, ' ');
  if (cleaned.length <= lineMax) return [cleaned, ''];
  const cut = cleaned.lastIndexOf(' ', lineMax);
  const splitAt = cut > Math.floor(lineMax * 0.45) ? cut : lineMax;
  const first = cleaned.slice(0, splitAt).trim();
  const rest = clipText(cleaned.slice(splitAt).trim(), lineMax);
  return [first, rest];
}

function formatMapTimestamp(iso?: string): string {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) {
    return new Date().toISOString().replace('T', ' ').slice(0, 19);
  }
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}:${ss}`;
}

interface CityCoord {
  x: number;
  y: number;
}

// Coordinates mapped to the transformed India silhouette (right of floating card, x: 425..845, y: 80..680)
const INDIA_CITY_COORDS: Array<{ keywords: string[]; coord: CityCoord }> = [
  { keywords: ['srinagar', 'jammu', 'leh', 'ladakh', 'kashmir'], coord: { x: 510, y: 108 } },
  { keywords: ['chandigarh', 'shimla', 'amritsar', 'ludhiana', 'punjab', 'haryana'], coord: { x: 518, y: 162 } },
  { keywords: ['delhi', 'new delhi', 'noida', 'gurgaon', 'gurugram', 'faridabad', 'ghaziabad'], coord: { x: 536, y: 196 } },
  { keywords: ['jaipur', 'jodhpur', 'udaipur', 'kota', 'rajasthan', 'bikaner'], coord: { x: 498, y: 236 } },
  { keywords: ['lucknow', 'kanpur', 'agra', 'varanasi', 'prayagraj', 'uttar pradesh'], coord: { x: 594, y: 232 } },
  { keywords: ['ahmedabad', 'surat', 'vadodara', 'rajkot', 'gujarat', 'gandhinagar'], coord: { x: 448, y: 312 } },
  { keywords: ['bhopal', 'indore', 'gwalior', 'jabalpur', 'madhya pradesh'], coord: { x: 534, y: 314 } },
  { keywords: ['patna', 'gaya', 'ranchi', 'bihar', 'jharkhand'], coord: { x: 668, y: 268 } },
  { keywords: ['kolkata', 'howrah', 'durgapur', 'siliguri', 'west bengal'], coord: { x: 722, y: 332 } },
  { keywords: ['guwahati', 'assam', 'shillong', 'imphal', 'agartala', 'aizawl'], coord: { x: 798, y: 224 } },
  { keywords: ['bhubaneswar', 'cuttack', 'puri', 'odisha'], coord: { x: 676, y: 392 } },
  { keywords: ['raipur', 'chhattisgarh', 'nagpur'], coord: { x: 584, y: 368 } },
  { keywords: ['mumbai', 'thane', 'navi mumbai', 'nashik', 'maharashtra'], coord: { x: 458, y: 416 } },
  { keywords: ['pune', 'aurangabad', 'kolhapur', 'solapur'], coord: { x: 482, y: 444 } },
  { keywords: ['goa', 'panaji', 'margao'], coord: { x: 468, y: 498 } },
  { keywords: ['hyderabad', 'warangal', 'telangana', 'secunderabad'], coord: { x: 556, y: 468 } },
  { keywords: ['visakhapatnam', 'vijayawada', 'tirupati', 'andhra'], coord: { x: 604, y: 492 } },
  { keywords: ['bengaluru', 'bangalore', 'mysuru', 'mysore', 'mangalore', 'karnataka'], coord: { x: 538, y: 556 } },
  { keywords: ['chennai', 'coimbatore', 'madurai', 'salem', 'trichy', 'tamil nadu'], coord: { x: 586, y: 548 } },
  { keywords: ['kochi', 'cochin', 'thiruvananthapuram', 'kozhikode', 'kerala'], coord: { x: 516, y: 616 } },
];

const PIN_PREFIX_COORDS: Record<string, CityCoord> = {
  '1': { x: 534, y: 192 }, // Delhi / North
  '2': { x: 592, y: 232 }, // UP / Uttarakhand
  '3': { x: 486, y: 266 }, // Rajasthan / Gujarat
  '4': { x: 486, y: 422 }, // Maharashtra / MP / Goa
  '5': { x: 554, y: 494 }, // Telangana / AP / Karnataka
  '6': { x: 562, y: 582 }, // Tamil Nadu / Kerala
  '7': { x: 726, y: 320 }, // West Bengal / Odisha / Northeast
  '8': { x: 662, y: 274 }, // Bihar / Jharkhand
};

function resolveIndiaLocation(text: string, postalCode = ''): CityCoord {
  const lower = text.trim().toLowerCase();
  for (const entry of INDIA_CITY_COORDS) {
    if (entry.keywords.some((k) => lower.includes(k))) {
      return entry.coord;
    }
  }
  const firstDigit = postalCode.trim().charAt(0);
  if (firstDigit && PIN_PREFIX_COORDS[firstDigit]) {
    return PIN_PREFIX_COORDS[firstDigit];
  }
  return { x: 542, y: 408 };
}

function resolveStageProgress(checkpointStage: string): number {
  switch (checkpointStage) {
    case 'Start delivery':
      return 0.02;
    case '10% delivery from company':
      return 0.10;
    case 'Middle way from company and user address':
      return 0.50;
    case 'Arrive door step':
      return 1.0;
    case 'Origin Dispatch Hub':
      return 0.22;
    case 'Regional Transit Hub':
      return 0.56;
    case 'Doorstep Delivered':
      return 1.0;
    case 'Out for Delivery':
    default:
      return 0.84;
  }
}

export function generateTrackingRouteMapSvg(input: TrackingMapInput): string {
  const originCoord = resolveIndiaLocation(input.companyOrigin || 'Jaipur');
  const destCoord = resolveIndiaLocation(`${input.city} ${input.street}`, input.postalCode);

  // If origin and destination fall on the exact same city, give origin a nearby hub offset
  const sameSpot =
    Math.hypot(originCoord.x - destCoord.x, originCoord.y - destCoord.y) < 18;
  const startCoord: CityCoord = sameSpot
    ? { x: Math.max(438, destCoord.x - 42), y: Math.max(120, destCoord.y - 36) }
    : originCoord;

  const progress = resolveStageProgress(input.checkpointStage);
  const liveX = Math.round(startCoord.x + (destCoord.x - startCoord.x) * progress);
  const liveY = Math.round(startCoord.y + (destCoord.y - startCoord.y) * progress);

  // Keep speech bubble inside canvas and away from top-right close button
  const fullStageLabel = clipText(input.checkpointStage, 44);
  const bubbleFontSize = fullStageLabel.length > 28 ? 12.5 : 15;
  const charUnitWidth = fullStageLabel.length > 28 ? 7.1 : 9;
  const bubbleWidth = Math.min(Math.max(fullStageLabel.length * charUnitWidth + 36, 170), 340);
  const bubbleX = Math.min(Math.max(liveX - bubbleWidth / 2, 422), 852 - bubbleWidth);
  const bubbleY = Math.max(liveY - 84, 72);
  const pointerX = Math.min(Math.max(liveX, bubbleX + 24), bubbleX + bubbleWidth - 24);

  const trackingText = escapeXml(clipText(input.trackingCode, 26));
  const recipientText = escapeXml(clipText(input.recipientName, 26));
  const phoneDisplay = input.recipientPhone
    ? input.recipientPhone.replace(/^\+91/, '')
    : 'Not provided';
  const phoneText = escapeXml(clipText(phoneDisplay, 20));
  const [addrLine1, addrLine2] = wrapTwoLines(
    `${input.street}, ${input.city} - ${input.postalCode}`,
    42
  );
  const [originLine1, originLine2] = wrapTwoLines(
    input.companyOrigin || 'Company Storage (Jaipur)',
    42
  );
  const stageText = escapeXml(fullStageLabel);
  const [cardStageLine1, cardStageLine2] = wrapTwoLines(input.checkpointStage, 34);
  const timestampText = escapeXml(formatMapTimestamp(input.capturedAt));
  const routeSummaryLine = escapeXml(
    clipText(`Company Storage → ${input.city} (${input.postalCode})`, 44)
  );

  const destCityLabel = escapeXml(clipText(input.city, 20));

  return `<svg xmlns="http://www.w3.org/2000/svg" width="880" height="820" viewBox="0 0 880 820">
  <defs>
    <filter id="cardShadow" x="-12%" y="-12%" width="128%" height="128%">
      <feDropShadow dx="0" dy="8" stdDeviation="14" flood-color="#0F172A" flood-opacity="0.14"/>
    </filter>
    <filter id="pillShadow" x="-15%" y="-15%" width="130%" height="145%">
      <feDropShadow dx="0" dy="4" stdDeviation="7" flood-color="#0F172A" flood-opacity="0.16"/>
    </filter>
    <filter id="btnShadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="2" stdDeviation="4" flood-color="#0F172A" flood-opacity="0.14"/>
    </filter>
  </defs>

  <!-- Google-Maps-Style Ocean Background -->
  <rect width="880" height="820" fill="#CFE5FB"/>

  <!-- Subtle Neighboring Landmass Context (Muted Beige-Gray) -->
  <g fill="#EAE8DF" stroke="#DCD8CE" stroke-width="1.2">
    <!-- NW Landmass -->
    <path d="M -20 -10 L 535 -10 L 505 70 L 478 130 L 420 218 L 368 256 L 348 282 L 260 305 L 180 280 L 105 240 L -20 265 Z"/>
    <!-- North Himalaya / Tibet -->
    <path d="M 525 -10 L 895 -10 L 895 215 L 855 200 L 795 162 L 735 194 L 680 198 L 620 185 L 555 152 L 505 70 Z"/>
    <!-- East Bangladesh / Myanmar -->
    <path d="M 732 232 L 764 236 L 782 285 L 812 292 L 855 212 L 895 220 L 895 430 L 845 395 L 795 340 L 758 312 L 724 284 Z"/>
  </g>

  <!-- INDIA MAP (Clean Off-White Landmass + State Borders + Major Cities) -->
  <g transform="translate(125, 12) scale(0.88)">
    <!-- India Mainland Silhouette -->
    <path d="M 460 50 L 505 64 L 534 102 L 512 142 L 548 174 L 588 194 L 628 208 L 676 204 L 696 194 L 708 214 L 748 204 L 784 174 L 826 184 L 842 214 L 816 246 L 802 294 L 786 318 L 768 280 L 754 254 L 714 248 L 696 288 L 668 348 L 622 404 L 572 462 L 536 516 L 522 576 L 518 640 L 498 696 L 472 742 L 444 704 L 424 650 L 404 596 L 386 524 L 372 460 L 366 404 L 352 374 L 324 382 L 294 358 L 312 332 L 282 314 L 296 294 L 336 292 L 350 260 L 378 220 L 404 170 L 422 126 L 418 88 L 440 64 Z"
          fill="#F7F5EE" stroke="#CEC9BC" stroke-width="2" stroke-linejoin="round"/>

    <!-- Sri Lanka Neighbor Island -->
    <path d="M 526 716 L 546 730 L 548 764 L 528 778 L 516 754 Z"
          fill="#ECEAE2" stroke="#D5D0C4" stroke-width="1.5"/>

    <!-- Subtle Indian State / Regional Borders -->
    <g fill="none" stroke="#E4E0D4" stroke-width="1.3" stroke-dasharray="4 3">
      <path d="M 418 140 L 485 150 L 525 182"/>
      <path d="M 380 220 L 455 215 L 495 275 L 430 330 L 350 318"/>
      <path d="M 485 190 L 575 215 L 615 275 L 545 315 L 475 288"/>
      <path d="M 365 375 L 465 385 L 545 375 L 580 425 L 490 465 L 385 450"/>
      <path d="M 545 315 L 650 325 L 688 310"/>
      <path d="M 490 465 L 560 470 L 585 520 L 520 555 L 430 535"/>
      <path d="M 430 535 L 490 590 L 520 640"/>
      <path d="M 444 635 L 480 650 L 496 694"/>
    </g>

    <!-- Subtle National Highway Corridors -->
    <g fill="none" stroke="#FFFFFF" stroke-width="3.2" stroke-linecap="round" opacity="0.85">
      <path d="M 465 205 L 425 245 L 365 332 L 378 455 L 402 476 L 472 612 L 526 602"/>
      <path d="M 465 205 L 532 242 L 612 275 L 675 352"/>
      <path d="M 465 205 L 505 340 L 492 508 L 472 612"/>
      <path d="M 378 455 L 492 508 L 575 450 L 675 352"/>
    </g>

    <!-- Water Labels -->
    <text x="275" y="540" font-family="sans-serif" font-size="14" font-style="italic" font-weight="600" fill="#7CA7D3" letter-spacing="2">ARABIAN SEA</text>
    <text x="640" y="560" font-family="sans-serif" font-size="14" font-style="italic" font-weight="600" fill="#7CA7D3" letter-spacing="2">BAY OF BENGAL</text>

    <!-- Major Indian Cities (Google Maps Ring Dots + Clean Labels) -->
    <g font-family="sans-serif" fill="#4B5563">
      <circle cx="465" cy="205" r="4" fill="#FFFFFF" stroke="#4B5563" stroke-width="1.8"/>
      <text x="475" y="203" font-size="15" font-weight="700" fill="#374151">New Delhi</text>

      <circle cx="425" cy="245" r="3.5" fill="#FFFFFF" stroke="#6B7280" stroke-width="1.6"/>
      <text x="434" y="249" font-size="13" font-weight="600">Jaipur</text>

      <circle cx="532" cy="242" r="3.5" fill="#FFFFFF" stroke="#6B7280" stroke-width="1.6"/>
      <text x="541" y="245" font-size="13" font-weight="600">Lucknow</text>

      <circle cx="365" cy="332" r="3.5" fill="#FFFFFF" stroke="#6B7280" stroke-width="1.6"/>
      <text x="374" y="336" font-size="13" font-weight="600">Ahmedabad</text>

      <circle cx="465" cy="336" r="3.2" fill="#FFFFFF" stroke="#6B7280" stroke-width="1.5"/>
      <text x="473" y="340" font-size="12" font-weight="600">Bhopal</text>

      <circle cx="612" cy="275" r="3.2" fill="#FFFFFF" stroke="#6B7280" stroke-width="1.5"/>
      <text x="620" y="279" font-size="12" font-weight="600">Patna</text>

      <circle cx="675" cy="352" r="4" fill="#FFFFFF" stroke="#4B5563" stroke-width="1.8"/>
      <text x="684" y="356" font-size="14" font-weight="700" fill="#374151">Kolkata</text>

      <circle cx="768" cy="236" r="3.2" fill="#FFFFFF" stroke="#6B7280" stroke-width="1.5"/>
      <text x="720" y="226" font-size="12" font-weight="600">Guwahati</text>

      <circle cx="378" cy="455" r="4" fill="#FFFFFF" stroke="#4B5563" stroke-width="1.8"/>
      <text x="387" y="454" font-size="14" font-weight="700" fill="#374151">Mumbai</text>

      <circle cx="402" cy="482" r="3.2" fill="#FFFFFF" stroke="#6B7280" stroke-width="1.5"/>
      <text x="411" y="486" font-size="12" font-weight="600">Pune</text>

      <circle cx="492" cy="508" r="3.8" fill="#FFFFFF" stroke="#4B5563" stroke-width="1.6"/>
      <text x="501" y="512" font-size="13" font-weight="600">Hyderabad</text>

      <circle cx="472" cy="612" r="4" fill="#FFFFFF" stroke="#4B5563" stroke-width="1.8"/>
      <text x="481" y="616" font-size="14" font-weight="700" fill="#374151">Bengaluru</text>

      <circle cx="526" cy="602" r="3.8" fill="#FFFFFF" stroke="#4B5563" stroke-width="1.6"/>
      <text x="535" y="606" font-size="13" font-weight="600">Chennai</text>

      <circle cx="438" cy="686" r="3.2" fill="#FFFFFF" stroke="#6B7280" stroke-width="1.5"/>
      <text x="447" y="690" font-size="12" font-weight="600">Kochi</text>
    </g>

    <text x="485" y="405" font-family="sans-serif" font-size="22" font-weight="700" fill="#9CA3AF" letter-spacing="6" opacity="0.55">INDIA</text>
  </g>

  <!-- Route Line on India Map from Company Origin to User Address -->
  <line x1="${startCoord.x}" y1="${startCoord.y}" x2="${destCoord.x}" y2="${destCoord.y}"
        stroke="#94A3B8" stroke-width="3" stroke-dasharray="7 6" stroke-linecap="round"/>
  <line x1="${startCoord.x}" y1="${startCoord.y}" x2="${liveX}" y2="${liveY}"
        stroke="#EF4444" stroke-width="3.5" stroke-linecap="round"/>

  <!-- Company Storage Origin Dot -->
  <g transform="translate(${startCoord.x}, ${startCoord.y})">
    <circle cx="0" cy="0" r="7" fill="#FFFFFF" stroke="#6B1A1E" stroke-width="3"/>
    <rect x="-54" y="11" width="108" height="18" rx="5" fill="#FFFFFF" opacity="0.94" stroke="#D1D5DB"/>
    <text x="0" y="23" text-anchor="middle" font-family="sans-serif" font-size="9.5" font-weight="700" fill="#6B1A1E">COMPANY STORAGE</text>
  </g>

  <!-- Destination City Pin -->
  <g transform="translate(${destCoord.x}, ${destCoord.y})">
    <circle cx="0" cy="0" r="8" fill="#EF4444" opacity="0.2"/>
    <circle cx="0" cy="0" r="4.5" fill="#EF4444" stroke="#FFFFFF" stroke-width="2"/>
    <text x="10" y="4" font-family="sans-serif" font-size="12" font-weight="700" fill="#1F2937">${destCityLabel}</text>
  </g>

  <!-- Live Navigation Marker (Red Dot + Red-Ringed Delivery Badge matching screenshot) -->
  <g transform="translate(${liveX}, ${liveY})">
    <circle cx="8" cy="14" r="6" fill="#EF4444" stroke="#FFFFFF" stroke-width="2"/>
    <circle cx="0" cy="-6" r="18" fill="#FFFFFF" stroke="#EF4444" stroke-width="2.5" filter="url(#pillShadow)"/>
    <!-- Crisp Mini Delivery Truck Icon inside badge -->
    <g transform="translate(-9, -12)" fill="#1F2937">
      <rect x="0" y="2" width="11" height="8" rx="1.2"/>
      <polygon points="11,4 15,4 17,7 17,10 11,10"/>
      <circle cx="3.5" cy="11.2" r="1.8" fill="#EF4444"/>
      <circle cx="13.5" cy="11.2" r="1.8" fill="#EF4444"/>
    </g>
  </g>

  <!-- Floating White Status Speech Bubble above Marker (matching screenshot) -->
  <g filter="url(#pillShadow)">
    <rect x="${bubbleX}" y="${bubbleY}" width="${bubbleWidth}" height="48" rx="12" fill="#FFFFFF"/>
    <polygon points="${pointerX - 8},${bubbleY + 47} ${pointerX + 8},${bubbleY + 47} ${pointerX},${bubbleY + 57}" fill="#FFFFFF"/>
    <text x="${bubbleX + bubbleWidth / 2}" y="${bubbleY + 29}" text-anchor="middle" font-family="sans-serif" font-size="${bubbleFontSize}" font-weight="700" fill="#111827">${stageText}</text>
  </g>

  <!-- Top-Right Close Button (matching screenshot) -->
  <g transform="translate(814, 20)" filter="url(#btnShadow)">
    <rect x="0" y="0" width="44" height="44" rx="10" fill="#FFFFFF"/>
    <line x1="15" y1="15" x2="29" y2="29" stroke="#374151" stroke-width="2.2" stroke-linecap="round"/>
    <line x1="29" y1="15" x2="15" y2="29" stroke="#374151" stroke-width="2.2" stroke-linecap="round"/>
  </g>

  <!-- Floating White Tracking Card on Left (exact layout from reference UI) -->
  <g transform="translate(26, 238)" filter="url(#cardShadow)">
    <rect x="0" y="0" width="382" height="492" rx="14" fill="#FFFFFF"/>

    <!-- Card Header: Tracking Code + Close X -->
    <text x="22" y="38" font-family="sans-serif" font-size="18" font-weight="800" fill="#111827" letter-spacing="0.3">${trackingText}</text>
    <g transform="translate(342, 24)" stroke="#6B7280" stroke-width="1.8" stroke-linecap="round">
      <line x1="0" y1="0" x2="11" y2="11"/>
      <line x1="11" y1="0" x2="0" y2="11"/>
    </g>
    <line x1="22" y1="56" x2="360" y2="56" stroke="#F1F5F9" stroke-width="1.5"/>

    <!-- Two-Column Row: Name & Mobile -->
    <text x="22" y="84" font-family="sans-serif" font-size="13.5" font-weight="600" fill="#C26D3B">Name:</text>
    <text x="22" y="108" font-family="sans-serif" font-size="14.5" font-weight="500" fill="#1F2937">${recipientText}</text>

    <text x="206" y="84" font-family="sans-serif" font-size="13.5" font-weight="600" fill="#C26D3B">Mobile:</text>
    <text x="206" y="108" font-family="sans-serif" font-size="14.5" font-weight="500" fill="#1F2937">${phoneText}</text>

    <!-- Delivery Address -->
    <text x="22" y="144" font-family="sans-serif" font-size="13.5" font-weight="600" fill="#C26D3B">Delivery Address:</text>
    <text x="22" y="168" font-family="sans-serif" font-size="14" font-weight="500" fill="#1F2937">${escapeXml(addrLine1)}</text>
    ${
      addrLine2
        ? `<text x="22" y="188" font-family="sans-serif" font-size="14" font-weight="500" fill="#1F2937">${escapeXml(addrLine2)}</text>`
        : ''
    }

    <!-- Company Storage Origin -->
    <text x="22" y="${addrLine2 ? 220 : 202}" font-family="sans-serif" font-size="13" font-weight="600" fill="#C26D3B">From:</text>
    <text x="22" y="${addrLine2 ? 242 : 224}" font-family="sans-serif" font-size="13.5" font-weight="500" fill="#374151">${escapeXml(originLine1)}</text>
    ${
      originLine2
        ? `<text x="22" y="${addrLine2 ? 260 : 242}" font-family="sans-serif" font-size="13.5" font-weight="500" fill="#374151">${escapeXml(originLine2)}</text>`
        : ''
    }

    <!-- Red Timeline Pin + Timestamp + Checkpoint Status -->
    <g transform="translate(22, ${addrLine2 || originLine2 ? 286 : 262})">
      <line x1="7" y1="12" x2="7" y2="${cardStageLine2 ? 54 : 38}" stroke="#FCA5A5" stroke-width="2.5" stroke-linecap="round"/>
      <circle cx="7" cy="7" r="6" fill="#EF4444"/>
      <text x="26" y="11" font-family="sans-serif" font-size="14" font-weight="700" fill="#EF4444">${timestampText}</text>
      <text x="26" y="34" font-family="sans-serif" font-size="14" font-weight="600" fill="#1F2937">${escapeXml(cardStageLine1)}</text>
      ${
        cardStageLine2
          ? `<text x="26" y="52" font-family="sans-serif" font-size="14" font-weight="600" fill="#1F2937">${escapeXml(cardStageLine2)}</text>`
          : ''
      }
      <text x="26" y="${cardStageLine2 ? 73 : 56}" font-family="sans-serif" font-size="12" font-weight="500" fill="#6B7280">${routeSummaryLine}</text>
    </g>
  </g>

  <!-- Clean Map Footer Attribution Strip (matching screenshot) -->
  <rect x="0" y="792" width="880" height="28" fill="#FFFFFF" opacity="0.72"/>
  <text x="22" y="810" font-family="sans-serif" font-size="13" font-weight="700" fill="#4B5563">India Tracking Map</text>
  <text x="860" y="810" text-anchor="end" font-family="sans-serif" font-size="11.5" fill="#4B5563">Map view · KalaKart Logistics</text>
</svg>`;
}
