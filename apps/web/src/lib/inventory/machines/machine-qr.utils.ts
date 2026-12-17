import QRCode from "qrcode";

import {
  MACHINE_QR_OPTIONS,
} from "./machine.constants";

export async function generateMachineQrCode(
  qrCode: string,
): Promise<string> {
  if (!qrCode.trim()) {
    throw new Error("Machine QR code is missing.");
  }

  return QRCode.toDataURL(
    qrCode,
    MACHINE_QR_OPTIONS,
  );
}

export function getMachineQrFilename(
  machineName: string | null,
  machineId: string,
): string {
  const safeName = (machineName || "machine")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

  return `${safeName || "machine"}-${machineId.slice(0, 8)}-qr.png`;
}