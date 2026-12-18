"use client";

import {
  useEffect,
  useRef,
  useState,
} from "react";

import type {
  AssignedWarehouseProduct,
  WarehouseProductMenuAction,
} from "@/lib/inventory/warehouses/warehouse-product.types";

type Props = {
  assignment: AssignedWarehouseProduct;
  onAction: (
    action: WarehouseProductMenuAction,
  ) => void;
};

export function WarehouseProductActionsMenu({
  assignment,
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

  function handleAction(
    action: WarehouseProductMenuAction,
  ) {
    setOpen(false);
    triggerRef.current?.focus();
    onAction(action);
  }

  const itemClass =
    "block w-full px-4 py-2.5 text-left text-sm transition hover:bg-latte-100";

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
        aria-label={`Actions for ${assignment.product.name}`}
        aria-expanded={open}
        onClick={() =>
          setOpen((previous) => !previous)
        }
        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-latte-200 text-espresso-950 hover:bg-latte-100"
      >
        <span
          aria-hidden="true"
          className="text-xl leading-none"
        >
          ⋯
        </span>
      </button>

      {open && (
        <div className="absolute right-0 top-full z-30 mt-2 w-56 overflow-hidden rounded-xl border border-latte-200 bg-crema-0 py-1 shadow-lg">
          <button
            type="button"
            onClick={() =>
              handleAction("edit")
            }
            className={itemClass}
          >
            Edit configuration
          </button>

          {assignment.is_active ? (
            <button
              type="button"
              onClick={() =>
                handleAction("deactivate")
              }
              className={`${itemClass} text-red-700`}
            >
              Deactivate assignment
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={
                  !assignment.product.is_active
                }
                title={
                  !assignment.product.is_active
                    ? "Catalog product is inactive"
                    : undefined
                }
                onClick={() =>
                  handleAction("activate")
                }
                className={`${itemClass} disabled:cursor-not-allowed disabled:opacity-40`}
              >
                Activate assignment
              </button>

              <button
                type="button"
                onClick={() =>
                  handleAction("remove")
                }
                className={`${itemClass} text-red-700`}
              >
                Remove assignment
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}