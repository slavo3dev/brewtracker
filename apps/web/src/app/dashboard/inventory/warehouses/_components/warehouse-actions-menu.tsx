"use client";

import { useEffect, useRef, useState } from "react";

import type {
  WarehouseStatus,
  WarehouseMenuAction,
} from "@/lib/inventory/warehouses/warehouse.types";

type Props = {
  warehouseName: string;
  status: WarehouseStatus;
  isCeo: boolean;
  onAction: (
    action: WarehouseMenuAction,
  ) => void;
};

type MenuItem = {
  action: WarehouseMenuAction;
  label: string;
  destructive?: boolean;
};

export function WarehouseActionsMenu({
  warehouseName,
  status,
  isCeo,
  onAction,
}: Props) {
  const [open, setOpen] = useState(false);

  const containerRef =
    useRef<HTMLDivElement>(null);

  const triggerRef =
    useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    function handlePointerDown(
      event: PointerEvent,
    ) {
      if (
        event.target instanceof Node &&
        !containerRef.current?.contains(
          event.target,
        )
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(
      event: KeyboardEvent,
    ) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener(
      "pointerdown",
      handlePointerDown,
    );

    document.addEventListener(
      "keydown",
      handleKeyDown,
    );

    return () => {
      document.removeEventListener(
        "pointerdown",
        handlePointerDown,
      );

      document.removeEventListener(
        "keydown",
        handleKeyDown,
      );
    };
  }, [open]);

  const items: MenuItem[] =
    status === "active"
      ? [
          {
            action: "edit",
            label: "Edit warehouse",
          },
          {
            action: "archive",
            label: "Archive warehouse",
            destructive: true,
          },
        ]
      : [
          {
            action: "restore",
            label: "Restore warehouse",
          },
          ...(isCeo
            ? [
                {
                  action: "delete" as const,
                  label: "Delete permanently",
                  destructive: true,
                },
              ]
            : []),
        ];

  function handleAction(
    action: WarehouseMenuAction,
  ) {
    setOpen(false);
    triggerRef.current?.focus();
    onAction(action);
  }

  return (
    <div
      ref={containerRef}
      className="relative inline-block text-left"
      onBlur={(event) => {
        if (
          !event.currentTarget.contains(
            event.relatedTarget,
          )
        ) {
          setOpen(false);
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-label={`Actions for ${warehouseName}`}
        aria-expanded={open}
        onClick={() =>
          setOpen((previous) => !previous)
        }
        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-latte-200 text-espresso-950 transition hover:bg-latte-100"
      >
        <span
          aria-hidden="true"
          className="text-xl leading-none"
        >
          ⋯
        </span>
      </button>

      {open && (
        <div className="absolute right-0 top-full z-30 mt-2 w-52 overflow-hidden rounded-xl border border-latte-200 bg-crema-0 py-1 shadow-lg">
          {items.map((item) => (
            <button
              key={item.action}
              type="button"
              onClick={() =>
                handleAction(item.action)
              }
              className={`block w-full px-4 py-2.5 text-left text-sm transition hover:bg-latte-100 ${
                item.destructive
                  ? "text-red-700"
                  : "text-espresso-950"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}