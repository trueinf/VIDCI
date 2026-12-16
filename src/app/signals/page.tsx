import Link from "next/link";
import { getCreators, getSignals } from "@/lib/db";

const TONE: Record<string, string> = { Active: "ok", Emerging: "acc", Fading: "warn", Weak: "bad" };

export default function Signals() {
  const signals = getSignals();
  const creators = getCreators();
  return (
    <>
      <header className="vh">
        <div>
          <div className="eyebrow">Discover</div>
          <h1>Signals</h1>
          <p className="sub">Lift is measured against each creator's own usual. Fading and weak signals never reach a brief. Intuition signals come from approved scout notes: weight = scout trust × ladder factor.</p>
        </div>
      </header>
      <div className="card">
        <div className="scroll">
          <table className="t">
            <thead><tr><th>Signal</th><th>Type</th><th>Measured on</th><th className="num">Lift</th><th>Status</th><th className="num">Creators in scope</th></tr></thead>
            <tbody>
              {signals.map((s) => {
                const inScope = s.type === "Intuition" ? `Everyone in ${s.momentId}` : s.type === "Craft" || s.type === "Timing" ? creators.length : creators.filter((c) => c.sig.includes(s.id)).length;
                return (
                  <tr key={s.id}>
                    <th scope="row">
                      <span className="sig">{s.id}</span> {s.name}
                      {s.noteId && <div className="foot">From scout note <Link href={`/scout?note=${s.noteId}`}>{s.noteId}</Link></div>}
                    </th>
                    <td>{s.type}</td>
                    <td>{s.metric}</td>
                    <td className="num">{s.type === "Intuition" ? `w ${s.weight?.toFixed(2)}` : `${s.lift.toFixed(1)}×`}</td>
                    <td><span className={`pill ${TONE[s.status] ?? ""}`}>{s.status}</span></td>
                    <td className="num">{s.status === "Fading" || s.status === "Weak" ? "Excluded" : inScope}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
