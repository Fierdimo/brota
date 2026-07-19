/**
 * Set de iconos SVG inline.
 *
 * Reemplaza los emoji (🎯💬📝📊💰) que se usaban como iconografía. Los emoji
 * renderizan distinto en cada sistema operativo, no heredan el color del texto
 * y son el señalador visual más fuerte de "producto amateur".
 *
 * Trazo de 1.75 sobre grilla de 24, terminaciones redondeadas: pesa parejo
 * junto al peso 550 de la tipografía. El color sale de `currentColor`, así que
 * un icono siempre coincide con el texto que acompaña.
 */

export type IconName =
  | "dashboard" | "agents" | "pipeline" | "tickets" | "plans" | "settings" | "knowledge"
  | "leadgen" | "support" | "content" | "research" | "invoice"
  | "plus" | "check" | "checkCircle" | "x" | "alert" | "alertCircle" | "info"
  | "arrowRight" | "chevronRight" | "chevronDown" | "externalLink"
  | "trash" | "copy" | "search" | "refresh" | "play" | "pause" | "send"
  | "creditCard" | "calendar" | "plug" | "code" | "users" | "fileText"
  | "sparkles" | "logout" | "user" | "bell" | "menu" | "sun" | "moon"
  | "messageSquare" | "trendingUp" | "zap" | "clock" | "inbox";

const PATHS: Record<IconName, React.ReactNode> = {
  // ── Navegación ───────────────────────────────────────────────────────────
  dashboard: <><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></>,
  agents: <><rect x="4" y="7" width="16" height="12" rx="2.5" /><path d="M12 7V4M9 13h.01M15 13h.01M9.5 16.5h5" /><path d="M2 12v2M22 12v2" /></>,
  pipeline: <><path d="M4 5h16M4 12h10M4 19h6" /><circle cx="19" cy="12" r="1.6" /><circle cx="14" cy="19" r="1.6" /></>,
  tickets: <><path d="M3 9V7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a2.5 2.5 0 0 0 0 5v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a2.5 2.5 0 0 0 0-5Z" /><path d="M13 5v3M13 11v2M13 16v3" /></>,
  plans: <><path d="M12 3 4 8.5 12 21l8-12.5L12 3Z" /><path d="M4 8.5h16M12 3l-3.5 5.5L12 21l3.5-12.5L12 3Z" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" /></>,
  knowledge: <><path d="M4 19.5V5a2 2 0 0 1 2-2h13v18H6.5A2.5 2.5 0 0 1 4 19.5Z" /><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H19" /><path d="M8 7h7M8 11h5" /></>,

  // ── Tipos de agente ──────────────────────────────────────────────────────
  leadgen: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" /></>,
  support: <><path d="M20 14.5A2.5 2.5 0 0 1 17.5 17H8l-4 3.5V6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5Z" /><path d="M9 10h.01M12 10h.01M15 10h.01" /></>,
  content: <><path d="M15.5 3.5a2.12 2.12 0 0 1 3 3L8 17l-4 1 1-4Z" /><path d="M13.5 5.5l3 3" /><path d="M4 21h16" /></>,
  research: <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>,
  invoice: <><path d="M5 21V4.5a1 1 0 0 1 1.5-.87L8.5 4.8l2-1.15a1 1 0 0 1 1 0l2 1.15 2-1.15A1 1 0 0 1 17.5 4.5V21l-2.5-1.4-2.5 1.4-2.5-1.4L7.5 21Z" /><path d="M9 9h6M9 13h4" /></>,

  // ── Acciones y estado ────────────────────────────────────────────────────
  plus: <path d="M12 5v14M5 12h14" />,
  check: <path d="m4.5 12.5 5 5 10-11" />,
  checkCircle: <><circle cx="12" cy="12" r="9" /><path d="m8 12.5 2.5 2.5 5.5-6" /></>,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  alert: <><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /><path d="M12 9v4M12 17h.01" /></>,
  alertCircle: <><circle cx="12" cy="12" r="9" /><path d="M12 8v4.5M12 16h.01" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 16v-4.5M12 8h.01" /></>,

  arrowRight: <path d="M5 12h13m-5-6 6 6-6 6" />,
  chevronRight: <path d="m9 5 7 7-7 7" />,
  chevronDown: <path d="m5 9 7 7 7-7" />,
  externalLink: <><path d="M14 4h6v6" /><path d="M20 4 11 13" /><path d="M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10" /></>,

  trash: <><path d="M4 7h16" /><path d="M9.5 7V5.5A1.5 1.5 0 0 1 11 4h2a1.5 1.5 0 0 1 1.5 1.5V7" /><path d="M6.5 7v12A1.5 1.5 0 0 0 8 20.5h8a1.5 1.5 0 0 0 1.5-1.5V7" /><path d="M10.5 11v5.5M13.5 11v5.5" /></>,
  copy: <><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15a2 2 0 0 1-1-1.7V6a2 2 0 0 1 2-2h7.3A2 2 0 0 1 15 5" /></>,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></>,
  refresh: <><path d="M20 11a8 8 0 0 0-13.7-5.3L3 9" /><path d="M4 13a8 8 0 0 0 13.7 5.3L21 15" /><path d="M3 4v5h5M21 20v-5h-5" /></>,
  play: <path d="M7 4.5v15l13-7.5Z" />,
  pause: <><rect x="7" y="4.5" width="4" height="15" rx="1" /><rect x="13" y="4.5" width="4" height="15" rx="1" /></>,
  send: <><path d="M21 3 3 10.5l7 3 3 7L21 3Z" /><path d="m10 13.5 3.5-3.5" /></>,

  // ── Objetos de dominio ───────────────────────────────────────────────────
  creditCard: <><rect x="2.5" y="5" width="19" height="14" rx="2.5" /><path d="M2.5 10h19" /><path d="M6 14.5h3" /></>,
  calendar: <><rect x="3.5" y="5" width="17" height="16" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  plug: <><path d="M9 3v6M15 3v6" /><path d="M6 9h12v2.5a6 6 0 0 1-12 0Z" /><path d="M12 17.5V21" /></>,
  code: <path d="m9 8-5 4 5 4M15 8l5 4-5 4" />,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16 5.2a3.5 3.5 0 0 1 0 6.6M18 15.3a6.5 6.5 0 0 1 3.5 4.7" /></>,
  fileText: <><path d="M13.5 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5Z" /><path d="M13.5 3v5.5H19" /><path d="M9 13h6M9 16.5h4" /></>,
  inbox: <><path d="M3 12h5l1.5 3h5L16 12h5" /><path d="M5.3 5.5 3 12v5a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5l-2.3-6.5A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.9 1.5Z" /></>,

  sparkles: <><path d="M12 3.5 13.6 8 18 9.5 13.6 11 12 15.5 10.4 11 6 9.5 10.4 8Z" /><path d="M18.5 15.5 19.3 18l2.2.8-2.2.8-.8 2.4-.8-2.4-2.2-.8 2.2-.8Z" /><path d="M5 3.5 5.6 5.4 7.5 6l-1.9.6L5 8.5l-.6-1.9L2.5 6l1.9-.6Z" /></>,
  trendingUp: <><path d="M3 17 9 11l4 4 8-8" /><path d="M15 7h6v6" /></>,
  zap: <path d="M13 2 4 13.5h7L11 22l9-11.5h-7Z" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5.2l3.2 2" /></>,
  messageSquare: <><path d="M21 14a2 2 0 0 1-2 2H8l-4 3.5V6a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2Z" /></>,

  // ── Cuenta y chrome ──────────────────────────────────────────────────────
  logout: <><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" /><path d="M10 8 6 12l4 4M6 12h9" /></>,
  user: <><circle cx="12" cy="8" r="3.75" /><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" /></>,
  bell: <><path d="M18 8.5a6 6 0 1 0-12 0c0 6-2 7.5-2 7.5h16s-2-1.5-2-7.5Z" /><path d="M13.7 20a2 2 0 0 1-3.4 0" /></>,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M2.5 12h2M19.5 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4" /></>,
  moon: <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z" />,
};

export default function Icon({
  name,
  size = 18,
  strokeWidth = 1.75,
  className,
  style,
}: {
  name: IconName;
  size?: number;
  strokeWidth?: number;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={{ flexShrink: 0, display: "block", ...style }}
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}
