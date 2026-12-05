import type { ServiceVisitListItem } from "./service-visit.types";

export type CompletedVisitHistoryFilters = {
  page: number;
  pageSize: number;
  clientId?: string;
  driverId?: string;
  dateFrom?: string;
  dateTo?: string;
};

export type CompletedVisitHistoryResult = {
  visits: ServiceVisitListItem[];
  total: number;
  page: number;
  pageSize: number;
};
