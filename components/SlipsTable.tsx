import ColumnFilter from "@/components/ColumnFilter";
import MemberActiveToggle from "@/components/MemberActiveToggle";
import MemberFieldInput from "@/components/MemberFieldInput";
import type { ComboOption } from "@/components/SearchSelect";

type Col = { key: string; label: string };
// Name column -> its "belongs to another chapter" flag (set from .xlsx bold).
const OTHER_CHAPTER_FLAG: Record<string, string> = {
  from_name: "from_is_other_chapter",
  to_name: "to_is_other_chapter",
  initiated_by_name: "initiated_by_is_other_chapter",
  met_with_name: "met_with_is_other_chapter",
  thanker_name: "thanker_is_other_chapter",
};

function Cell({ columnKey, value, row }: { columnKey: string; value: unknown; row: Record<string, unknown> }) {
  // Admin-only Active column (members list): the row itself carries the flag.
  if (columnKey === "active") {
    return (
      <MemberActiveToggle
        memberId={String(row.id ?? "")}
        name={String(row.name ?? "")}
        active={row.active !== false}
      />
    );
  }
  // Members list: Category / Company / Phone are editable input boxes (rows carry the `active` flag only there).
  if ((columnKey === "category" || columnKey === "company" || columnKey === "phone") && "active" in row && row.id) {
    return <MemberFieldInput memberId={String(row.id)} name={String(row.name ?? "")} field={columnKey} initial={value == null ? "" : String(value)} />;
  }
  if (columnKey === "inside_outside" && (value === "Inside" || value === "Outside")) {
    return <span className={`pill ${String(value).toLowerCase()}`}>{String(value)}</span>;
  }
  if (columnKey === "amount" && typeof value === "number") {
    return <>₹{value.toLocaleString("en-IN")}</>;
  }
  const flagKey = OTHER_CHAPTER_FLAG[columnKey];
  if (flagKey && row[flagKey] === true && value != null && String(value) !== "") {
    return (
      <>
        {String(value)} <span className="pill outside">Other chapter</span>
      </>
    );
  }
  return <>{value == null ? "" : String(value)}</>;
}

const CELL_W = [92, 78, 86, 70, 82];

export default function SlipsTable({
  columns,
  rows,
  filterable = [],
  textFilters = [],
  initialFilters = {},
  filterOptions = {},
  emptyHint = "No records yet — import a Report XLS to get started.",
  loading = false,
  activeToggle,
  indexStart = 0,
}: {
  columns: Col[];
  rows: Record<string, unknown>[];
  filterable?: string[];
  /** Filterable columns that use a free-text box instead of the dropdown (e.g. Category). */
  textFilters?: string[];
  initialFilters?: Record<string, string>;
  filterOptions?: Record<string, ComboOption[]>;
  emptyHint?: string;
  loading?: boolean;
  /** Rows on earlier pages: the Sr. No. column keeps counting across pages. */
  indexStart?: number;
  /** Boolean URL filter shown as a checkbox inside its column's header cell. */
  activeToggle?: { param: string; label: string; checked: boolean; inactiveChecked?: boolean; onChange: (mode: string) => void };
}) {
  // Same row height the real cells produce: pills (Inside/Outside) render
  // taller than plain text, so shimmer cells must match per table.
  const cellH = columns.some((c) => c.key === "inside_outside") ? 24 : 18;
  const skeletonRows = Math.max(rows.length, 5);
  return (
    <div className="table-card">
      <div className="table-scroll">
        <table className="grid">
          <thead>
            <tr>
              <th className="idx">
                <span className="th-label">Sr. No.</span>
              </th>
              {columns.map((c) => (
                <th key={c.key}>
                  {activeToggle && c.key === activeToggle.param ? (
                    <span style={{ display: "inline-flex", gap: 10 }}>
                      <label className="check-inline">
                        <input
                          type="checkbox"
                          checked={activeToggle.checked}
                          onChange={(e) => activeToggle.onChange(e.target.checked ? "1" : "")}
                        />
                        {c.label}
                      </label>
                      {activeToggle.inactiveChecked !== undefined ? (
                        <label className="check-inline">
                          <input
                            type="checkbox"
                            checked={activeToggle.inactiveChecked}
                            onChange={(e) => activeToggle.onChange(e.target.checked ? "0" : "")}
                          />
                          Inactive
                        </label>
                      ) : null}
                    </span>
                  ) : filterable.includes(c.key) ? (
                    <ColumnFilter
                      paramKey={`c_${c.key}`}
                      defaultValue={initialFilters[c.key] ?? ""}
                      options={filterOptions[c.key] ?? []}
                      label={c.label}
                      allLabel={c.key === "bni_week" ? "All weeks" : undefined}
                      clearValue={c.key === "bni_week" ? "all" : undefined}
                      text={textFilters.includes(c.key)}
                      multiSelect={c.key !== "bni_week" && c.key !== "chapter" && c.key !== "other_chapter_member"}
                    />
                  ) : (
                    <span className="th-label">{c.label}</span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading
              ? Array.from({ length: skeletonRows }, (_, i) => (
                  <tr key={`skel-${i}`}>
                    <td className="idx">
                      <span className="skel" style={{ display: "block", height: cellH, width: 22, borderRadius: 4, margin: "0 auto" }} />
                    </td>
                    {columns.map((c, j) => (
                      <td key={c.key}>
                        <span
                          className="skel"
                          style={{
                            display: "block",
                            height: cellH,
                            width: `${CELL_W[(i + j) % CELL_W.length]}%`,
                            borderRadius: 4,
                          }}
                        />
                      </td>
                    ))}
                  </tr>
                ))
              : rows.map((r, i) => (
                  <tr key={(r.id as string) ?? i}>
                    <td className="idx">{indexStart + i + 1}</td>
                    {columns.map((c) => (
                      <td key={c.key}>
                        <Cell columnKey={c.key} value={r[c.key]} row={r} />
                      </td>
                    ))}
                  </tr>
                ))}
          </tbody>
        </table>
      </div>
      {!loading && rows.length === 0 ? (
        <div className="empty-state">{emptyHint}</div>
      ) : null}
    </div>
  );
}
