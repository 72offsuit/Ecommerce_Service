"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import styles from "./controls.module.css";

type Variant = "primary" | "secondary";

export function ActionButton({
  variant = "primary", locked = false, className = "", type = "button", onClick, "aria-disabled": ariaDisabled, ...props
}: ComponentProps<"button"> & { variant?: Variant; locked?: boolean }) {
  return (
    <button
      {...props}
      type={type}
      aria-disabled={locked ? true : ariaDisabled}
      onClick={locked ? (event) => event.preventDefault() : onClick}
      className={`${styles.button} ${styles[variant]} ${locked ? styles.locked : ""} ${className}`}
    />
  );
}

export function StoreLink({
  variant, locked = false, className = "", children, onClick, onAuxClick, ...props
}: ComponentProps<typeof Link> & { variant?: Variant; locked?: boolean }) {
  const appearance = variant ? `${styles.button} ${styles[variant]}` : styles.textLink;

  return (
    <Link
      {...props}
      aria-disabled={locked ? true : props["aria-disabled"]}
      onClick={locked ? (event) => event.preventDefault() : onClick}
      onAuxClick={locked ? (event) => event.preventDefault() : onAuxClick}
      className={`${appearance} ${locked ? styles.locked : ""} ${className}`}
    >
      {children}
    </Link>
  );
}
