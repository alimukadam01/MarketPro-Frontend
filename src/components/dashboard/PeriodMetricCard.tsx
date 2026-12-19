import { MetricCard } from "@/components/dashboard/MetricCard";
import { usePeriodFetch, usePersistentPeriod } from "@/hooks/use-period";
import { CARD_PERIODS, periodHint } from "../../../services/periods";

type Period = { key: string; from?: string; to?: string };
// The figures come from plain-JS API helpers, so they are untyped here the
// way every other API response in the app is.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Summary = any;

interface PeriodMetricCardProps {
  title: string;
  /** Remembers this card's period in the browser: "dashboard-sales-invoiced". */
  storageKey: string;
  defaultPeriod: Period;
  /** Asks for the figures for a period; the response carries `period`. */
  fetcher: (period: Period) => Promise<Summary | null>;
  /** Picks this card's figure out of the response, formatted. */
  pick: (data: Summary) => string | number;
  /** Picks the card's second line, if it has one: "Advances PKR 2,000". */
  pickDetail?: (data: Summary) => string;
  errorMessage: string;
  /** Passed to the card, e.g. a column span. */
  className?: string;
  /** The periods offered. Cards leave out All time unless they ask for it
   *  (Total Business on a customer or supplier does). */
  periodOptions?: { key: string; label: string }[];
}

/**
 * A metric card with its own period switch, for the dashboard: each card is
 * about one figure and keeps its own period, so it fetches for itself.
 */
export function PeriodMetricCard({
  title, storageKey, defaultPeriod, fetcher, pick, pickDetail, errorMessage, periodOptions = CARD_PERIODS, className,
}: PeriodMetricCardProps) {
  const [period, setPeriod] = usePersistentPeriod(storageKey, defaultPeriod);
  const { data, loading, refreshing, error } = usePeriodFetch(fetcher, period, errorMessage);

  return (
    <MetricCard
      title={title}
      className={className}
      value={data ? pick(data) : null}
      detail={pickDetail ? (data ? pickDetail(data) : " ") : undefined}
      // The period in words under the figure. A fetcher that combines
      // several figures may hand back `period_label` instead of a period.
      hint={data && !data.period && data.period_label ? data.period_label : periodHint(data?.period)}
      loading={loading}
      valueLoading={refreshing}
      error={error}
      period={period}
      periodOptions={periodOptions}
      onPeriodChange={setPeriod}
    />
  );
}
