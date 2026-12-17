"use client";

import { useState } from "react";

import type {
  ManagedMachine,
  MachineMenuAction,
} from "@/lib/inventory/machines/machine.types";

type Props = {
  machine: ManagedMachine;
  onAction: (action: MachineMenuAction) => void;
  disabled?: boolean;
};

type MenuItem = {
  action: MachineMenuAction;
  label: string;
  destructive?: boolean;
};

export function MachineActionsMenu({
  machine,
  onAction,
  disabled = false,
}: Props) {
  const [selection, setSelection] = useState("");

  const isArchived = machine.status === "retired";

  const items: MenuItem[] = isArchived
    ? [
        {
          action: "restore",
          label: "Restore machine",
        },
      ]
    : [
        {
          action: "edit",
          label: "Edit details",
        },
        {
          action: "transfer",
          label: "Transfer machine",
        },
        {
          action: "set_status",
          label: "Change status",
        },
        {
          action: "archive",
          label: "Archive machine",
        },
        {
          action: "delete",
          label: "Delete permanently",
          destructive: true,
        },
      ];

  return (
    <select
      aria-label={`Actions for ${machine.name ?? "machine"}`}
      value={selection}
      disabled={disabled}
      onChange={(event) => {
        const action = items.find(
          (item) => item.action === event.target.value,
        );

        setSelection("");

        if (action) {
          onAction(action.action);
        }
      }}
      className="rounded-xl border border-latte-200 bg-crema-0 px-3 py-2 text-xs font-medium text-espresso-950 disabled:opacity-40"
    >
      <option value="">Actions</option>

      {items.map((item) => (
        <option
          key={item.action}
          value={item.action}
        >
          {item.label}
        </option>
      ))}
    </select>
  );
}