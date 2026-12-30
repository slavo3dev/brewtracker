"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

import { DASHBOARD_NAVIGATION } from "./navigation.config";

type OpenMenu = number | "mobile" | null;

const MENU_CLOSE_DELAY_MS = 180;

export function DashboardNavigation() {
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);

  const navigationRef = useRef<HTMLDivElement>(null);

  const closeTimeoutRef = useRef<
    ReturnType<typeof setTimeout> | null
  >(null);

  const navigationId = useId();

  const cancelPendingClose = useCallback(() => {
    if (closeTimeoutRef.current !== null) {
      clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
  }, []);

  const closeMenu = useCallback(() => {
    cancelPendingClose();
    setOpenMenu(null);
  }, [cancelPendingClose]);

  function toggleMenu(menu: OpenMenu) {
    cancelPendingClose();

    setOpenMenu((current) =>
      current === menu ? null : menu,
    );
  }

  function openDesktopMenu(index: number) {
    cancelPendingClose();
    setOpenMenu(index);
  }

  function scheduleMenuClose(
    index: number,
    groupElement: HTMLDivElement,
  ) {
    cancelPendingClose();

    closeTimeoutRef.current = setTimeout(() => {
      closeTimeoutRef.current = null;

      const focusedElement = document.activeElement;
      const trigger = groupElement.querySelector("button");

      // Keep the dropdown visible while a link
      // inside it has keyboard focus.
      if (
        focusedElement &&
        focusedElement !== trigger &&
        groupElement.contains(focusedElement)
      ) {
        return;
      }

      setOpenMenu((current) =>
        current === index ? null : current,
      );
    }, MENU_CLOSE_DELAY_MS);
  }

  useEffect(() => {
    if (openMenu === null) {
      return;
    }

    function handlePointerDown(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        navigationRef.current &&
        !navigationRef.current.contains(event.target)
      ) {
        closeMenu();
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") {
        return;
      }

      const activeButton =
        navigationRef.current?.querySelector<HTMLButtonElement>(
          'button[aria-expanded="true"]',
        );

      closeMenu();

      activeButton?.focus();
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
  }, [openMenu, closeMenu]);

  useEffect(() => {
    return () => {
      cancelPendingClose();
    };
  }, [cancelPendingClose]);

  return (
    <div ref={navigationRef}>
      {/* Desktop navigation */}
      <div className="hidden items-center gap-1 md:flex lg:gap-3">
        {DASHBOARD_NAVIGATION.map((group, index) => {
          const isOpen = openMenu === index;

          const panelId =
            `${navigationId}-desktop-${index}`;

          return (
            <div
              key={group.label}
              className="relative"
              onPointerEnter={(event) => {
                if (event.pointerType === "mouse") {
                  openDesktopMenu(index);
                }
              }}
              onPointerLeave={(event) => {
                if (event.pointerType === "mouse") {
                  scheduleMenuClose(
                    index,
                    event.currentTarget,
                  );
                }
              }}
              onBlur={(event) => {
                if (
                  !event.currentTarget.contains(
                    event.relatedTarget,
                  )
                ) {
                  setOpenMenu((current) =>
                    current === index ? null : current,
                  );
                }
              }}
            >
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => toggleMenu(index)}
                className={[
                  "flex min-h-9 cursor-pointer items-center",
                  "gap-1.5 whitespace-nowrap rounded-lg px-3 py-2",
                  "text-[13px] font-medium transition-colors duration-150",
                  "focus-visible:outline-none",
                  "focus-visible:ring-2 focus-visible:ring-copper-500",
                  isOpen
                    ? "bg-copper-100 text-copper-600"
                    : "text-espresso-800 hover:bg-latte-100 hover:text-copper-600",
                ].join(" ")}
              >
                <span>{group.label}</span>

                <svg
                  aria-hidden="true"
                  viewBox="0 0 20 20"
                  fill="none"
                  className={[
                    "h-3.5 w-3.5 shrink-0",
                    "transition-transform duration-200",
                    isOpen ? "rotate-180" : "",
                  ].join(" ")}
                >
                  <path
                    d="m5 7.5 5 5 5-5"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>

              <div
                id={panelId}
                hidden={!isOpen}
                className="absolute left-0 top-full z-50 min-w-56 pt-2"
              >
                <div className="rounded-xl border border-latte-200 bg-crema-0 p-2 shadow-lg ring-1 ring-espresso-950/5">
                  {group.links.map((link) => (
                    <Link
                      key={link.href}
                      href={link.href}
                      onClick={closeMenu}
                      className={[
                        "block rounded-lg px-3 py-2.5",
                        "text-sm font-medium text-espresso-800",
                        "transition-colors duration-150",
                        "hover:bg-latte-100 hover:text-copper-600",
                        "focus-visible:outline-none",
                        "focus-visible:bg-latte-100",
                        "focus-visible:ring-2 focus-visible:ring-copper-500",
                      ].join(" ")}
                    >
                      {link.label}
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Mobile navigation */}
      <div className="relative md:hidden">
        <button
          type="button"
          aria-expanded={openMenu === "mobile"}
          aria-controls={`${navigationId}-mobile`}
          onClick={() => toggleMenu("mobile")}
          className={[
            "flex min-h-9 items-center gap-2 rounded-lg",
            "border border-latte-200 px-3 py-1.5",
            "text-sm font-medium transition-colors",
            "focus-visible:outline-none",
            "focus-visible:ring-2 focus-visible:ring-copper-500",
            openMenu === "mobile"
              ? "bg-copper-100 text-copper-600"
              : "text-espresso-800 hover:bg-latte-100",
          ].join(" ")}
        >
          <span>Menu</span>

          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            fill="none"
            className={[
              "h-3.5 w-3.5 shrink-0",
              "transition-transform duration-200",
              openMenu === "mobile" ? "rotate-180" : "",
            ].join(" ")}
          >
            <path
              d="m5 7.5 5 5 5-5"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>

        <div
          id={`${navigationId}-mobile`}
          hidden={openMenu !== "mobile"}
          className="absolute right-0 top-full z-50 mt-3 max-h-[75vh] w-64 overflow-y-auto rounded-xl border border-latte-200 bg-crema-0 p-4 shadow-lg"
        >
          {DASHBOARD_NAVIGATION.map((group) => (
            <div
              key={group.label}
              className="mb-4 last:mb-0"
            >
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-steam-400">
                {group.label}
              </p>

              {group.links.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={closeMenu}
                  className={[
                    "block rounded-lg px-3 py-2.5",
                    "text-sm font-medium text-espresso-800",
                    "transition-colors duration-150",
                    "hover:bg-latte-100 hover:text-copper-600",
                    "focus-visible:outline-none",
                    "focus-visible:ring-2 focus-visible:ring-copper-500",
                  ].join(" ")}
                >
                  {link.label}
                </Link>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}