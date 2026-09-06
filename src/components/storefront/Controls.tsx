"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import styles from "./controls.module.css";

type Variant = "primary" | "secondary";

export function ActionButton({
  variant = "primary", className = "", type = "button", ...props
}: ComponentProps<"button"> & { variant?: Variant }) {
  return <button {...props} type={type} className={`${styles.button} ${styles[variant]} ${className}`} />;
}

export function StoreLink({
  variant, disabled = false, className = "", children, ...props
}: ComponentProps<typeof Link> & { variant?: Variant; disabled?: boolean }) {
  const appearance = variant ? `${styles.button} ${styles[variant]}` : styles.textLink;

  if (disabled) {
    return <span role="link" aria-disabled="true" aria-label={props["aria-label"]} aria-current={props["aria-current"]} className={`${appearance} ${styles.disabled} ${className}`}>{children}</span>;
  }

  return <Link {...props} className={`${appearance} ${className}`}>{children}</Link>;
}
