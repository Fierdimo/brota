/**
 * Primitivas de UI.
 *
 * Antes había ~680 objetos `style={{}}` inline reimplementando estos mismos
 * patrones en cada página, con hexes hardcodeados que puenteaban los tokens.
 * Todo lo visual de acá vive en globals.css; estos componentes solo eligen
 * clases y estructura.
 */

"use client";

import { useEffect } from "react";
import Link from "next/link";
import Icon, { type IconName } from "./Icon";

/* ── Card ─────────────────────────────────────────────────────────────── */

export function Card({
  children,
  className = "",
  accent,
  interactive,
  flush,
  quiet,
  style,
  ...rest
}: React.HTMLAttributes<HTMLDivElement> & {
  accent?: string;
  interactive?: boolean;
  flush?: boolean;
  quiet?: boolean;
}) {
  const cls = [
    "card",
    accent && "card-accent",
    interactive && "card-interactive",
    flush && "card-flush",
    quiet && "card-quiet",
    className,
  ].filter(Boolean).join(" ");

  return (
    <div className={cls} style={accent ? { ...style, ["--accent" as string]: accent } : style} {...rest}>
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  subtitle,
  icon,
  action,
  children,
}: {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: IconName;
  action?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="card-header">
      {children ?? (
        <div className="cluster" style={{ gap: "var(--sp-3)", flexWrap: "nowrap", minWidth: 0 }}>
          {icon && <span className="icon-box icon-box-sm"><Icon name={icon} size={15} /></span>}
          <div style={{ minWidth: 0 }}>
            <h3 style={{ fontSize: "var(--fs-md)" }}>{title}</h3>
            {subtitle && <div className="text-sm muted">{subtitle}</div>}
          </div>
        </div>
      )}
      {action && <div className="cluster" style={{ flexWrap: "nowrap" }}>{action}</div>}
    </div>
  );
}

export function CardBody({ children, className = "", ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={`card-body ${className}`} {...rest}>{children}</div>;
}

export function CardFooter({ children, className = "", ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={`card-footer ${className}`} {...rest}>{children}</div>;
}

export function CardSection({ children, className = "", ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={`card-section ${className}`} {...rest}>{children}</div>;
}

/* ── Button ───────────────────────────────────────────────────────────── */

type ButtonVariant = "primary" | "ghost" | "subtle" | "danger" | "dangerGhost" | "link";
type ButtonSize = "sm" | "md" | "lg";

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary: "",
  ghost: "btn-ghost",
  subtle: "btn-subtle",
  danger: "btn-danger",
  dangerGhost: "btn-danger-ghost",
  link: "btn-link",
};

function buttonClass(variant: ButtonVariant, size: ButtonSize, block?: boolean, extra = "") {
  return [
    "btn",
    VARIANT_CLASS[variant],
    size !== "md" && `btn-${size}`,
    block && "btn-block",
    extra,
  ].filter(Boolean).join(" ");
}

export function Button({
  children,
  variant = "primary",
  size = "md",
  icon,
  iconRight,
  block,
  loading,
  className = "",
  disabled,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  iconRight?: IconName;
  block?: boolean;
  loading?: boolean;
}) {
  const iconSize = size === "sm" ? 13 : size === "lg" ? 17 : 15;
  return (
    <button
      className={buttonClass(variant, size, block, className)}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <Icon name="refresh" size={iconSize} className="spin" /> : icon && <Icon name={icon} size={iconSize} />}
      {children}
      {iconRight && <Icon name={iconRight} size={iconSize} />}
    </button>
  );
}

/**
 * Mismo look que Button pero navega. Un <button> con onClick rompe el
 * click-medio y "abrir en pestaña nueva", que la gente usa todo el tiempo.
 *
 * Usa `Link` y no un `<a>` pelado: un `<a href>` dispara una recarga completa
 * del documento, y eso desmonta el shell entero en cada click.
 */
export function ButtonLink({
  children,
  href,
  variant = "primary",
  size = "md",
  icon,
  iconRight,
  block,
  className = "",
  ...rest
}: React.AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  iconRight?: IconName;
  block?: boolean;
}) {
  const iconSize = size === "sm" ? 13 : size === "lg" ? 17 : 15;
  // Los destinos externos y los `mailto:` no pasan por el router de Next.
  const isExternal = /^(https?:|mailto:|tel:)/.test(href);
  const cls = buttonClass(variant, size, block, className);

  if (isExternal) {
    return (
      <a href={href} className={cls} {...rest}>
        {icon && <Icon name={icon} size={iconSize} />}
        {children}
        {iconRight && <Icon name={iconRight} size={iconSize} />}
      </a>
    );
  }
  return (
    <Link href={href} className={cls} {...rest}>
      {icon && <Icon name={icon} size={iconSize} />}
      {children}
      {iconRight && <Icon name={iconRight} size={iconSize} />}
    </Link>
  );
}

export function IconButton({
  name,
  label,
  variant = "subtle",
  size = "md",
  className = "",
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  name: IconName;
  label: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  return (
    <button
      className={buttonClass(variant, size, false, `btn-icon ${className}`)}
      aria-label={label}
      title={label}
      {...rest}
    >
      <Icon name={name} size={size === "sm" ? 14 : 16} />
    </button>
  );
}

/* ── Badge / estado ───────────────────────────────────────────────────── */

type Tone = "neutral" | "success" | "warn" | "danger" | "info" | "brand" | "outline";

const TONE_CLASS: Record<Tone, string> = {
  neutral: "",
  success: "badge-success",
  warn: "badge-warn",
  danger: "badge-danger",
  info: "badge-info",
  brand: "badge-brand",
  outline: "badge-outline",
};

export function Badge({
  children,
  tone = "neutral",
  icon,
  className = "",
  ...rest
}: React.HTMLAttributes<HTMLSpanElement> & { tone?: Tone; icon?: IconName }) {
  return (
    <span className={`badge ${TONE_CLASS[tone]} ${className}`} {...rest}>
      {icon && <Icon name={icon} size={11} strokeWidth={2.2} />}
      {children}
    </span>
  );
}

export function StatusDot({ status }: { status: "active" | "paused" | "inactive" }) {
  const cls = { active: "dot-active", paused: "dot-paused", inactive: "dot-inactive" }[status];
  return <span className={`dot ${cls}`} />;
}

/* ── IconBox ──────────────────────────────────────────────────────────── */

export function IconBox({
  name,
  accent,
  tint,
  size = "md",
}: {
  name: IconName;
  accent?: string;
  tint?: string;
  size?: "sm" | "md" | "lg";
}) {
  const cls = size === "lg" ? "icon-box icon-box-lg" : size === "sm" ? "icon-box icon-box-sm" : "icon-box";
  const glyph = size === "lg" ? 20 : size === "sm" ? 14 : 17;
  return (
    <span className={cls} style={tint ? { background: tint, color: accent } : undefined}>
      <Icon name={name} size={glyph} />
    </span>
  );
}

/* ── Banner ───────────────────────────────────────────────────────────── */

const BANNER_ICON: Record<string, IconName> = {
  warn: "alert",
  danger: "alertCircle",
  info: "info",
  success: "checkCircle",
  neutral: "info",
};

export function Banner({
  tone = "neutral",
  title,
  children,
  action,
  icon,
}: {
  tone?: "neutral" | "warn" | "danger" | "info" | "success";
  title: React.ReactNode;
  children?: React.ReactNode;
  action?: React.ReactNode;
  icon?: IconName;
}) {
  return (
    <div className={`banner ${tone !== "neutral" ? `banner-${tone}` : ""}`}>
      <span className="banner-icon"><Icon name={icon ?? BANNER_ICON[tone]} size={17} /></span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="banner-title">{title}</div>
        {children && <div className="banner-text">{children}</div>}
      </div>
      {action && <div className="cluster" style={{ flexWrap: "nowrap" }}>{action}</div>}
    </div>
  );
}

/* ── Progress ─────────────────────────────────────────────────────────── */

export function Progress({
  value,
  tone = "",
  small,
}: {
  value: number;
  tone?: "" | "is-warn" | "is-danger";
  small?: boolean;
}) {
  return (
    <div className={`progress ${small ? "progress-sm" : ""}`} role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <div className={`progress-bar ${tone}`} style={{ width: `${Math.min(Math.max(value, 0), 100)}%` }} />
    </div>
  );
}

/* ── Stat ─────────────────────────────────────────────────────────────── */

export function Stat({
  label,
  value,
  meta,
  icon,
  accent,
  tint,
  href,
}: {
  label: string;
  value: React.ReactNode;
  meta?: React.ReactNode;
  icon?: IconName;
  accent?: string;
  tint?: string;
  href?: string;
}) {
  const inner = (
    <>
      <div className="cluster-between" style={{ alignItems: "flex-start" }}>
        <div style={{ minWidth: 0 }}>
          <div className="stat-label">{label}</div>
          <div className="stat-value">{value}</div>
        </div>
        {icon && <IconBox name={icon} accent={accent} tint={tint} />}
      </div>
      {meta && <div className="stat-meta">{meta}</div>}
    </>
  );

  if (href) {
    return (
      <Link href={href} className="card card-interactive" style={{ display: "block", color: "var(--text)" }}>
        {inner}
      </Link>
    );
  }
  return <Card>{inner}</Card>;
}

/* ── EmptyState ───────────────────────────────────────────────────────── */

export function EmptyState({
  icon = "inbox",
  title,
  text,
  action,
}: {
  icon?: IconName;
  title: string;
  text?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="empty">
      <span className="icon-box"><Icon name={icon} size={21} /></span>
      <div className="empty-title">{title}</div>
      {text && <p className="empty-text">{text}</p>}
      {action && <div className="empty-action">{action}</div>}
    </div>
  );
}

/* ── Tabs ─────────────────────────────────────────────────────────────── */

export function Tabs<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: { key: T; label: string; icon?: IconName; count?: number }[];
  active: T;
  onChange: (key: T) => void;
}) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.key}
          role="tab"
          aria-selected={active === t.key}
          className="tab"
          onClick={() => onChange(t.key)}
        >
          {t.icon && <Icon name={t.icon} size={15} />}
          {t.label}
          {t.count !== undefined && t.count > 0 && (
            <span className="badge" style={{ fontSize: 10, padding: "1px 6px" }}>{t.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}

export function Segmented<T extends string>({
  options,
  active,
  onChange,
}: {
  options: { key: T; label: string }[];
  active: T;
  onChange: (key: T) => void;
}) {
  return (
    <div className="segmented" role="tablist">
      {options.map((o) => (
        <button key={o.key} role="tab" aria-selected={active === o.key} onClick={() => onChange(o.key)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ── PageHeader ───────────────────────────────────────────────────────── */

export function PageHeader({
  title,
  subtitle,
  breadcrumb,
  action,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  breadcrumb?: { label: string; href: string }[];
  action?: React.ReactNode;
}) {
  return (
    <header style={{ marginBottom: "var(--sp-6)" }}>
      {breadcrumb && breadcrumb.length > 0 && (
        <nav className="cluster" style={{ gap: "var(--sp-1)", marginBottom: "var(--sp-2)" }}>
          {breadcrumb.map((b, i) => (
            <span key={b.href} className="cluster" style={{ gap: "var(--sp-1)" }}>
              {i > 0 && <Icon name="chevronRight" size={13} style={{ color: "var(--faint)" }} />}
              <a href={b.href} className="text-sm muted" style={{ fontWeight: 500 }}>{b.label}</a>
            </span>
          ))}
        </nav>
      )}
      <div className="cluster-between" style={{ alignItems: "flex-start" }}>
        <div style={{ minWidth: 0 }}>
          <h1>{title}</h1>
          {subtitle && <p className="muted" style={{ marginTop: 2 }}>{subtitle}</p>}
        </div>
        {action && <div className="cluster" style={{ flexWrap: "nowrap" }}>{action}</div>}
      </div>
    </header>
  );
}

/* ── Drawer ───────────────────────────────────────────────────────────── */

/**
 * Panel lateral para configuración que se toca una vez y después casi nunca.
 *
 * Cierra con Escape y con click en el fondo: un panel modal del que solo se
 * sale por la X es de las cosas que más rápido se sienten mal hechas.
 */
export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    // Sin esto el fondo scrollea detrás del panel y se pierde la posición.
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <>
      <div className="drawer-scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={title}>
        <div className="drawer-head">
          <div style={{ minWidth: 0 }}>
            <h2 style={{ fontSize: "var(--fs-lg)" }}>{title}</h2>
            {subtitle && <p className="text-sm muted">{subtitle}</p>}
          </div>
          <IconButton name="x" label="Cerrar" onClick={onClose} />
        </div>
        <div className="drawer-body">{children}</div>
        {footer && <div className="drawer-foot">{footer}</div>}
      </aside>
    </>
  );
}

/* ── Skeleton ─────────────────────────────────────────────────────────── */

export function Skeleton({ height = 16, width = "100%", radius }: { height?: number; width?: string | number; radius?: number }) {
  return <div className="skeleton" style={{ height, width, borderRadius: radius }} />;
}

export function PageSkeleton() {
  return (
    <div className="wrap stack-lg">
      <Skeleton height={30} width={220} />
      <div className="grid-auto">
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} height={92} radius={15} />)}
      </div>
      <Skeleton height={260} radius={15} />
    </div>
  );
}

export { Icon };
export type { IconName };
