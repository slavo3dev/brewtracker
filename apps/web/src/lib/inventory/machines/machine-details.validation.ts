import type {
  MachineDetailsTab,
} from "./machine-details.types";

const MACHINE_DETAILS_TABS: MachineDetailsTab[] = [
  "overview",
  "assignment",
  "lifecycle",
  "service",
  "meter",
  "qr",
];

export function parseMachineDetailsParams(
  params: Record<
    string,
    string | string[] | undefined
  >,
): {
  tab: MachineDetailsTab;
  page: number;
} {
  const rawTab =
    typeof params.tab === "string"
      ? params.tab
      : "overview";

  const tab = MACHINE_DETAILS_TABS.includes(
    rawTab as MachineDetailsTab,
  )
    ? (rawTab as MachineDetailsTab)
    : "overview";

  const rawPage =
    typeof params.page === "string"
      ? Number(params.page)
      : 1;

  const page =
    Number.isSafeInteger(rawPage) &&
    rawPage >= 1 &&
    rawPage <= 100_000
      ? rawPage
      : 1;

  return {
    tab,
    page,
  };
}