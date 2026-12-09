"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import SlipsTable from "@/components/SlipsTable";
import DateRangeFilter from "@/components/DateRangeFilter";
import FilterBar from "@/components/FilterBar";
import MultiSelectToggle from "@/components/MultiSelectToggle";
import type { ComboOption } from "@/components/SearchSelect";
import { findRangeToken, parseRangeToken, rangeTitle, weekBounds, weekChoiceOptions, type WeekOption } from "@/lib/weeks";

type Col = { key: string; label: string };

// `inactiveChecked` (optional): a second checkbox that keeps only the inactive rows (param=0).
type ActiveToggle = { param: string; label: string; checked: boolean; inactiveChecked?: boolean };

export default function ListShell({
  title,
  total,
  page,
  pageSize,
  basePath,
  q,
  weekId,
  weeks,
  columns,
  rows,
  kind,
  filterable = [],
  textFilters = [],
  columnFilters = {},
  filterOptions = {},
  hideWeekBar = false,
  sub,
  activeToggle,
}: {
  title: string;
  total: number;
  page: number;
  pageSize: number;
  basePath: string;
  q: string;
  weekId: string;
  weeks: WeekOption[];
  columns: Col[];
  rows: Record<string, unknown>[];
  /** Slip type for section coloring (one-to-one / referral / tyfcb / visitor). */
  kind?: string;
  filterable?: string[];
  /** Filterable columns shown as a free-text box instead of a dropdown. */
  textFilters?: string[];
  columnFilters?: Record<string, string>;
  filterOptions?: Record<string, ComboOption[]>;
  /** Week lives in the header cell filter instead of the top bar. */
  hideWeekBar?: boolean;
  /** Extra line under the title (e.g. the active/inactive counts). */
  sub?: string;
  /** Optional boolean URL filter rendered as a checkbox in its column's header cell. */
  activeToggle?: ActiveToggle;
}) {
  const router = useRouter();
  const search = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const activeWeek = weeks.find((w) => w.id === weekId);
  // A date range lives in the same parameter as the week filter (the header filter writes c_bni_week, old links `week`).
  const activeRange = findRangeToken(search.get("c_bni_week") ?? search.get("week"));
  const range = parseRangeToken(activeRange);
  const bounds = weekBounds(weeks);
  const weekCount = weekId.split(",").map((s) => s.trim()).filter(Boolean).length;
  const go = (url: string) => startTransition(() => router.push(url));
  // Keep every active filter (q, week, c_* columns) across pagination.
  const pageQuery = (p: number) => {
    const params = new URLSearchParams(search.toString());
    params.set("page", String(p));
    return `${basePath}?${params.toString()}`;
  };
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  // Compact page list: 1 … c-1 c c+1 … N
  const pageItems: (number | "…")[] = [];
  for (let p = 1; p <= totalPages; p++) {
    if (p === 1 || p === totalPages || Math.abs(p - page) <= 2) {
      pageItems.push(p);
    } else if (pageItems[pageItems.length - 1] !== "…") {
      pageItems.push("…");
    }
  }

  return (
    <div data-stat={kind}>
      <div className="page-head">
        <h1>
          {title}
          <span className="count-badge">
            {rows.length === 0
              ? "0"
              : total <= rows.length
                ? total.toLocaleString("en-IN")
                : `${((page - 1) * pageSize + 1).toLocaleString("en-IN")}–${((page - 1) * pageSize + rows.length).toLocaleString("en-IN")} of ${total.toLocaleString("en-IN")}`}
          </span>
        </h1>
        {sub ? <p className="sub muted">{sub}</p> : null}
        {range ? (
          <p className="sub muted">
            Filtered to {rangeTitle(range.from, range.to)} · {weekCount} week{weekCount === 1 ? "" : "s"}
          </p>
        ) : activeWeek ? (
          <p className="sub muted">
            Filtered to {activeWeek.label}
          </p>
        ) : weekCount > 1 ? (
          <p className="sub muted">Filtered to {weekCount} weeks</p>
        ) : null}
      </div>

      <div className="toolbar">
        <FilterBar
          basePath={basePath}
          q={q}
          weekId={weekId}
          weeks={hideWeekBar ? [] : weeks}
          hideSearch
          onNavigate={go}
        />
        {weeks.length > 0 ? (
          <DateRangeFilter paramKey="c_bni_week" readKeys={["c_bni_week", "week"]} clearKeys={["week"]} min={bounds.min} max={bounds.max} />
        ) : null}
        {q || weekId || activeToggle?.checked || activeToggle?.inactiveChecked || Object.keys(columnFilters).length > 0 ? (
          <Link href={basePath}>
            <button type="button">Clear all</button>
          </Link>
        ) : null}
      </div>

      {filterable.length > 0 ? <MultiSelectToggle /> : null}

      <div className="table-overlay-wrap">
        <SlipsTable
          columns={columns}
          rows={rows}
          filterable={filterable}
          textFilters={textFilters}
          initialFilters={columnFilters}
          filterOptions={activeRange && filterOptions.bni_week ? { ...filterOptions, bni_week: [...weekChoiceOptions([], activeRange), ...filterOptions.bni_week] } : filterOptions}
          indexStart={(page - 1) * pageSize}
          loading={isPending}
          activeToggle={
            activeToggle
              ? {
                  ...activeToggle,
                  // mode: "1" = active only, "0" = inactive only, "" = everyone.
                  onChange: (mode: string) => {
                    const params = new URLSearchParams(search.toString());
                    if (mode) params.set(activeToggle.param, mode);
                    else params.delete(activeToggle.param);
                    params.delete("page");
                    go(`${basePath}?${params.toString()}`);
                  },
                }
              : undefined
          }
        />
      </div>

      <div className="pager">
        <button type="button" disabled={page <= 1 || isPending} onClick={() => go(pageQuery(Math.max(1, page - 1)))}>
          ← Prev
        </button>
        {pageItems.map((p, i) =>
          p === "…" ? (
            <span key={`gap-${i}`} className="page-gap">…</span>
          ) : (
            <button
              key={p}
              type="button"
              className={p === page ? "page-num active" : "page-num"}
              disabled={p === page || isPending}
              onClick={() => go(pageQuery(p))}
            >
              {p}
            </button>
          ),
        )}
        <button type="button" disabled={page >= totalPages || isPending} onClick={() => go(pageQuery(page + 1))}>
          Next →
        </button>
      </div>
    </div>
  );
}
