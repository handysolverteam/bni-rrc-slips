import { Bar } from "@/components/Skeletons";

/**
 * Loading state of /121-conclave. It reuses the real page's classes (`wrap conclave-page`, `conclave-stats`,
 * `card conclave-card`, ...) so every block has the same position and size as the content that replaces it.
 */
export default function Loading() {
  return (
    <main className="wrap conclave-page" aria-busy="true" aria-label="Loading 121 Conclave">
      <div className="page-head conclave-head">
        <h1>121 Conclave</h1>
        <p className="sub muted">
          <Bar w={300} h={14} />
        </p>
      </div>
      <div className="conclave">
        <div className="conclave-stats">
          {[0, 1, 2].map((i) => (
            <div key={i} className="conclave-stat">
              <Bar w={46} h={26} />
              <Bar w={92} h={11} />
            </div>
          ))}
          <div className="conclave-stat wide">
            <Bar w={190} h={18} />
            <Bar w={170} h={11} />
          </div>
        </div>

        <section className="card conclave-card">
          <header className="conclave-card-head">
            <Bar w={150} h={22} />
          </header>
          <div className="conclave-hint">
            <Bar h={13} />
            <div style={{ height: 6 }} />
            <Bar w="62%" h={13} />
          </div>
          <div className="conclave-fields">
            <div className="conclave-field">
              <Bar w={100} h={14} />
              <Bar h={46} r={10} />
            </div>
            <span className="conclave-link" aria-hidden="true">
              ↔
            </span>
            <div className="conclave-field">
              <Bar w={100} h={14} />
              <Bar h={46} r={10} />
            </div>
          </div>
          <div className="conclave-actions">
            <Bar w={150} h={38} r={10} />
            <Bar w={130} h={13} />
          </div>
        </section>

        <section className="card conclave-card">
          <header className="conclave-card-head">
            <Bar w={170} h={22} />
          </header>
          <div className="conclave-empty">
            <Bar w={32} h={32} r={16} />
            <Bar w={300} h={13} />
          </div>
        </section>

        <section className="card conclave-card">
          <header className="conclave-card-head">
            <Bar w={210} h={22} />
            <Bar w={220} h={38} r={10} />
          </header>
          <div className="conclave-hint">
            <Bar h={13} />
          </div>
          <div className="conclave-table" style={{ padding: 12, display: "flex", flexDirection: "column", gap: 14 }}>
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} style={{ display: "flex", gap: 24 }}>
                <Bar w={130} h={14} />
                <Bar h={14} />
              </div>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
