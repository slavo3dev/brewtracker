import {
  MACHINE_STATUSES,
  MACHINE_OPERATIONAL_STATUSES,
  MACHINE_DELETE_CONFIRMATION,
  MACHINE_REASON_MAX_LENGTH,
} from "./machine.constants";

import type {
  MachineFilters,
  MachineFormInput,
  MachineStatus,
  UpdateMachineInput,
  MachineOperation,
} from "./machine.types";

type SearchParams = Record<
  string,
  string | string[] | undefined
>;

function getParam(
  params: SearchParams,
  key: string,
): string {
  const value = params[key];

  return typeof value === "string" ? value : "";
}

export function parseMachineFilters(
  params: SearchParams,
): MachineFilters {
  const status = getParam(params, "status");
  const location = getParam(params, "location");
  const page = Number(getParam(params, "page"));

  return {
    search: getParam(params, "search")
      .trim()
      .slice(0, 100),

    status: MACHINE_STATUSES.includes(
      status as MachineStatus,
    )
      ? (status as MachineStatus)
      : "all",

    region: getParam(params, "region")
      .trim()
      .slice(0, 100),

    location:
      location === "client" ||
      location === "warehouse" ||
      location === "unassigned"
        ? location
        : "all",

    page:
      Number.isSafeInteger(page) && page > 0
        ? Math.min(page, 100000)
        : 1,
  };
}

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value,
  );
}

export function validateMachineMetadata(
  input: UpdateMachineInput | MachineFormInput,
) {
  if (
    typeof input.name !== "string" ||
    !input.name.trim()
  ) {
    throw new Error("Machine name is required.");
  }

  const fields = [
    input.name,
    input.model,
    input.serialNumber,
    input.qrCode,
  ];

  if (
    fields.some(
      (value) =>
        typeof value !== "string" ||
        value.length > 200,
    )
  ) {
    throw new Error(
      "Machine details must not exceed 200 characters.",
    );
  }

  if (typeof input.installedAt !== "string") {
    throw new Error("Invalid installation date.");
  }

  if (input.installedAt) {
    const date = new Date(
      `${input.installedAt}T00:00:00Z`,
    );

    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(
        input.installedAt,
      ) ||
      Number.isNaN(date.getTime()) ||
      date.toISOString().slice(0, 10) !==
        input.installedAt
    ) {
      throw new Error("Invalid installation date.");
    }
  }

  return {
    name: input.name.trim(),
    model: input.model.trim(),
    serialNumber: input.serialNumber.trim(),
    qrCode: input.qrCode.trim(),
    installedAt: input.installedAt,
  };
}

export function validateCreateMachine(
  input: MachineFormInput,
) {
  const metadata = validateMachineMetadata(input);

  if (
    input.destinationType !== "client" &&
    input.destinationType !== "warehouse"
  ) {
    throw new Error("Invalid destination type.");
  }

  if (!isUuid(input.destinationId)) {
    throw new Error(
      "Select a valid machine destination.",
    );
  }

  return {
    ...metadata,
    destinationType: input.destinationType,
    destinationId: input.destinationId,
  };
}

export function validateUpdateMachine(
  input: UpdateMachineInput,
) {
  const metadata = validateMachineMetadata(input);

  if (!isUuid(input.machineId)) {
    throw new Error("Invalid machine identifier.");
  }

  if (!metadata.qrCode) {
    throw new Error("Machine QR code is required.");
  }

  return {
    ...metadata,
    machineId: input.machineId,
  };
}

function validateMachineReason(reason: string): string {
  if (typeof reason !== "string") {
    throw new Error("A valid reason is required.");
  }

  const value = reason.trim();

  if (!value) {
    throw new Error("A reason is required.");
  }

  if (value.length > MACHINE_REASON_MAX_LENGTH) {
    throw new Error(
      `Reason must not exceed ${MACHINE_REASON_MAX_LENGTH} characters.`,
    );
  }

  return value;
}

export function validateMachineOperation(
  input: MachineOperation,
): MachineOperation {
  if (!input || typeof input !== "object") {
    throw new Error("Invalid machine operation.");
  }

  if (
    typeof input.machineId !== "string" ||
    !isUuid(input.machineId)
  ) {
    throw new Error("Invalid machine identifier.");
  }

  switch (input.type) {
    case "transfer": {
      if (
        input.destinationType !== "client" &&
        input.destinationType !== "warehouse"
      ) {
        throw new Error("Invalid destination type.");
      }

      if (
        typeof input.destinationId !== "string" ||
        !isUuid(input.destinationId)
      ) {
        throw new Error("Select a valid destination.");
      }

      return {
        ...input,
        reason: validateMachineReason(input.reason),
      };
    }

    case "set_status":
    case "restore": {
      if (
        !MACHINE_OPERATIONAL_STATUSES.includes(
          input.status,
        )
      ) {
        throw new Error("Invalid machine status.");
      }

      return {
        ...input,
        reason: validateMachineReason(input.reason),
      };
    }

    case "archive":
      return {
        ...input,
        reason: validateMachineReason(input.reason),
      };

    case "delete": {
      if (
        input.confirmation !==
        MACHINE_DELETE_CONFIRMATION
      ) {
        throw new Error(
          "Type DELETE to confirm permanent deletion.",
        );
      }

      return input;
    }

    default:
      throw new Error("Unsupported machine operation.");
  }
}