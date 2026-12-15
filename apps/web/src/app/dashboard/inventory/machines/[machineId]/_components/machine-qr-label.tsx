"use client";

import { useEffect, useRef, useState } from "react";

import type {
  ManagedMachine,
} from "@/lib/inventory/machines/machine.types";

import {
  generateMachineQrCode,
  getMachineQrFilename,
} from "@/lib/inventory/machines/machine-qr.utils";

type Props = {
  machine: ManagedMachine;
};

type QrState =
  | { status: "loading" }
  | { status: "ready"; dataUrl: string }
  | { status: "error"; message: string };

function MachineQrPreview({
  machine,
  qrCode,
}: {
  machine: ManagedMachine;
  qrCode: string;
}) {
  const [state, setState] = useState<QrState>({
    status: "loading",
  });

  const labelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;

    generateMachineQrCode(qrCode)
      .then((dataUrl) => {
        if (!cancelled) {
          setState({
            status: "ready",
            dataUrl,
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setState({
            status: "error",
            message: "Unable to generate the machine QR code.",
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [qrCode]);

  function handlePrint() {
    if (
      state.status !== "ready" ||
      !labelRef.current
    ) {
      return;
    }

    window.print();
  }

  return (
    <div className="space-y-6">
      {state.status === "loading" && (
        <div
          role="status"
          className="flex justify-center py-10 text-sm text-steam-400"
        >
          Generating QR code...
        </div>
      )}

      {state.status === "error" && (
        <div
          role="alert"
          className="rounded-xl bg-red-50 p-4 text-sm text-red-700"
        >
          {state.message}
        </div>
      )}

      {state.status === "ready" && (
        <>
          <div className="flex justify-center">
            <div
              ref={labelRef}
              id="machine-print-label"
              className="w-full max-w-sm rounded-xl border border-gray-200 bg-white p-6 text-center text-black"
            >
              <p className="text-lg font-bold">
                BrewTracker
              </p>

              <h3 className="mt-3 break-words font-semibold">
                {machine.name || "Unnamed machine"}
              </h3>

              {machine.model && (
                <p className="mt-1 text-sm">
                  {machine.model}
                </p>
              )}

              {machine.serial_number && (
                <p className="mt-1 break-all text-xs">
                  S/N: {machine.serial_number}
                </p>
              )}

              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={state.dataUrl}
                alt="Scannable machine QR code"
                width={240}
                height={240}
                className="mx-auto mt-4 block h-auto w-60 max-w-full"
              />

              <p className="mt-2 break-all font-mono text-xs">
                {qrCode}
              </p>

              <p className="mt-4 text-xs">
                Scan using the BrewTracker mobile app
              </p>
            </div>
          </div>

          <div className="flex flex-wrap justify-center gap-3 print:hidden">
            <a
              href={state.dataUrl}
              download={getMachineQrFilename(
                machine.name,
                machine.id,
              )}
              className="inline-flex items-center justify-center rounded-xl border border-latte-200 px-5 py-3 text-sm font-medium text-espresso-950 hover:bg-latte-100"
            >
              Download PNG
            </a>

            <button
              type="button"
              onClick={handlePrint}
              className="rounded-xl bg-copper-500 px-5 py-3 text-sm font-medium text-white hover:opacity-90"
            >
              Print label
            </button>
          </div>
        </>
      )}

      <style jsx global>{`
        @media print {
          body * {
            visibility: hidden !important;
          }

          #machine-print-label,
          #machine-print-label * {
            visibility: visible !important;
          }

          #machine-print-label {
            position: absolute !important;
            top: 0 !important;
            left: 0 !important;
            width: 80mm !important;
            max-width: 80mm !important;
            box-sizing: border-box !important;
            margin: 0 !important;
            padding: 5mm !important;
            border: 1px solid black !important;
            border-radius: 0 !important;
            background: white !important;
            color: black !important;
            break-inside: avoid !important;
            print-color-adjust: exact;
            -webkit-print-color-adjust: exact;
          }

          #machine-print-label img {
            width: 45mm !important;
            height: 45mm !important;
          }
        }
      `}</style>
    </div>
  );
}

export function MachineQrLabel({
  machine,
}: Props) {
  return (
    <section className="rounded-2xl border border-latte-200 bg-crema-0 p-6">
      <h2 className="text-lg font-semibold text-espresso-950">
        Machine QR code
      </h2>

      <p className="mt-1 text-sm text-steam-400">
        Download or print the unique QR label used
        to identify this machine during service visits.
      </p>

      <div className="mt-6">
        {!machine.qr_code?.trim() ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-5">
            <h3 className="font-medium text-amber-900">
              No QR code assigned
            </h3>

            <p className="mt-2 text-sm text-amber-800">
              Return to Machines and edit this machine
              to assign a unique QR code.
            </p>
          </div>
        ) : (
          <MachineQrPreview
            key={machine.qr_code}
            machine={machine}
            qrCode={machine.qr_code}
          />
        )}
      </div>

      <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 print:hidden">
        <p className="text-sm font-medium text-amber-900">
          Important
        </p>

        <p className="mt-1 text-sm text-amber-800">
          If the machine QR code is changed, previously
          printed labels will no longer match its current
          identifier. Replace all existing labels after
          changing the QR code.
        </p>
      </div>
    </section>
  );
}