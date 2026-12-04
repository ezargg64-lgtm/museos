"use client";

import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import type { Agent, AgentPresence, Task } from "@/lib/types";
import {
  agentPresence,
  PRESENCE_LABEL,
  TASK_STATUS_LABEL,
} from "@/lib/utils";

export function PresenceStatus({
  agent,
  tasks,
  now,
}: {
  agent: Agent;
  tasks: Task[];
  now: number;
}) {
  const presence: AgentPresence = agentPresence(agent, tasks, now);
  return (
    <span className="status">
      <span className={`dot ${presence}`} aria-hidden="true" />
      {PRESENCE_LABEL[presence]}
    </span>
  );
}

export function TaskStatus({ status }: { status: string }) {
  return (
    <span className="status">
      <span className={`dot ${status}`} aria-hidden="true" />
      {TASK_STATUS_LABEL[status] ?? status}
    </span>
  );
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      <p>{body}</p>
      {action}
    </div>
  );
}

export function Modal({
  title,
  sub,
  onClose,
  children,
}: {
  title: string;
  sub?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const modalRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const modal = modalRef.current;
    const focusables = () =>
      Array.from(
        modal?.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      ).filter((el) => !el.hasAttribute("disabled"));
    // respect autoFocus inside the form; otherwise focus the dialog
    if (!modal?.contains(document.activeElement)) {
      (focusables()[0] ?? modal)?.focus();
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const items = focusables();
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      previouslyFocused?.focus?.();
    };
  }, []);

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={modalRef}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
      >
        <div className="modal-head">
          <h2>{title}</h2>
          <button
            type="button"
            className="btn ghost small"
            onClick={onClose}
            aria-label="Tutup"
          >
            <X size={19} />
          </button>
        </div>
        {sub ? <p className="sub">{sub}</p> : null}
        {children}
      </div>
    </div>
  );
}

export function Notice({
  kind,
  children,
}: {
  kind?: "error" | "ok";
  children: ReactNode;
}) {
  return (
    <div className={`notice${kind ? ` ${kind}` : ""}`} role={kind === "error" ? "alert" : "status"}>
      {children}
    </div>
  );
}
