import { useMemo, useRef, useState } from "react";
import { Badge, Button, CommitInput, Empty, Field, IconButton, PageHead, Spinner } from "../../components/ui.jsx";
import { useApp, usePlanner } from "../../lib/context.js";
import { autoSeat, freeSeat, guestStatus, invitesByParty, seatPositions, TABLE_SHAPES, tableSize } from "../../lib/stats.js";
import { fullName, initials } from "../../lib/util.js";
import { useGuestData, usePlannerData } from "./data.js";

const FLOOR = { w: 1800, h: 1200 };

export default function Seating() {
  const { backend, run, toast } = useApp();
  const { wid, editable } = usePlanner();
  const { guests, parties, invites, loading } = useGuestData();
  const [tables, loadingT] = usePlannerData("tables");
  const [selectedGuest, setSelectedGuest] = useState(null);
  const [selectedTable, setSelectedTable] = useState(null);
  const [dragPos, setDragPos] = useState(null); // { id, x, y } while a table is moving
  const [shape, setShape] = useState("round");
  const [q, setQ] = useState("");
  const [hideDeclined, setHideDeclined] = useState(true);
  const [printing, setPrinting] = useState(false);
  const floorRef = useRef();

  const partyById = useMemo(() => Object.fromEntries(parties.map((p) => [p.id, p])), [parties]);
  const inv = useMemo(() => invitesByParty(invites), [invites]);
  const declined = (g) => guestStatus(g, partyById[g.partyId], inv[g.partyId]) === "declined";
  const guestById = Object.fromEntries(guests.map((g) => [g.id, g]));

  const unseated = guests
    .filter((g) => !g.tableId)
    .filter((g) => !(hideDeclined && declined(g)))
    .filter((g) => !q || fullName(g).toLowerCase().includes(q.toLowerCase()));

  const assign = (guestId, tableId, seat) => {
    if (!editable) return;
    const table = tables.find((t) => t.id === tableId);
    if (!table) return;
    let target = seat;
    if (target == null || target < 0) {
      target = freeSeat(table, guests.filter((g) => g.id !== guestId));
      if (target < 0) return toast(`${table.name} is full.`, "error");
    }
    const occupant = guests.find((g) => g.tableId === tableId && g.seat === target && g.id !== guestId);
    const mover = guestById[guestId];
    const ops = [{ type: "update", path: `weddings/${wid}/guests/${guestId}`, data: { tableId, seat: target } }];
    // Dropping onto a taken seat swaps the two guests.
    if (occupant) ops.push({ type: "update", path: `weddings/${wid}/guests/${occupant.id}`, data: { tableId: mover?.tableId || null, seat: mover?.tableId ? mover.seat : null } });
    run(() => backend.batch(ops));
    setSelectedGuest(null);
  };

  const unseat = (guestId) => run(() => backend.updateDoc(`weddings/${wid}/guests/${guestId}`, { tableId: null, seat: null }));

  const addTable = async () => {
    const n = tables.length;
    const def = TABLE_SHAPES[shape];
    const id = await run(() => backend.addDoc(`weddings/${wid}/tables`, {
      name: `Table ${n + 1}`, shape, seats: def.defaultSeats,
      x: 60 + (n % 5) * 300, y: 60 + Math.floor(n / 5) * 280, createdAt: Date.now(),
    }));
    if (id) setSelectedTable(id);
  };

  const doAutoSeat = async () => {
    const moves = autoSeat({ guests, tables, skip: declined });
    if (!moves.length) return toast(tables.length ? "Nobody left to seat (or no free seats)." : "Add some tables first.", "info");
    await run(() => backend.batch(moves.map((m) => ({ type: "update", path: `weddings/${wid}/guests/${m.guestId}`, data: { tableId: m.tableId, seat: m.seat } }))), `Seated ${moves.length} guests`);
  };

  const clearAll = async () => {
    const seated = guests.filter((g) => g.tableId);
    if (!seated.length || !window.confirm("Unseat everyone?")) return;
    await run(() => backend.batch(seated.map((g) => ({ type: "update", path: `weddings/${wid}/guests/${g.id}`, data: { tableId: null, seat: null } }))));
  };

  // ── table dragging (pointer events, so it works with mouse, pen and touch) ──
  const startDrag = (e, table) => {
    if (!editable || e.button > 0) return;
    e.preventDefault();
    setSelectedTable(table.id);
    const startX = e.clientX;
    const startY = e.clientY;
    let pos = { id: table.id, x: table.x, y: table.y };
    const move = (ev) => {
      const size = tableSize(table);
      pos = {
        id: table.id,
        x: Math.max(0, Math.min(FLOOR.w - size.w, table.x + ev.clientX - startX)),
        y: Math.max(0, Math.min(FLOOR.h - size.h, table.y + ev.clientY - startY)),
      };
      setDragPos(pos);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (pos.x !== table.x || pos.y !== table.y) {
        run(() => backend.updateDoc(`weddings/${wid}/tables/${table.id}`, { x: Math.round(pos.x), y: Math.round(pos.y) })).then(() => setDragPos(null));
      } else setDragPos(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  if (loading || loadingT) return <Spinner />;
  const table = tables.find((t) => t.id === selectedTable);
  const seatedCount = guests.filter((g) => g.tableId).length;
  const capacity = tables.reduce((s, t) => s + (t.seats || 0), 0);

  if (printing) return <PrintView tables={tables} guests={guests} inv={inv} onClose={() => setPrinting(false)} />;

  return (
    <div className="page page-wide">
      <PageHead title="Seating chart" sub={`${seatedCount} of ${guests.length} guests seated · ${capacity} seats at ${tables.length} tables`}>
        <Button variant="ghost" icon="print" onClick={() => setPrinting(true)} disabled={!tables.length}>Print / escort cards</Button>
        {editable && <Button variant="ghost" icon="wand" onClick={doAutoSeat}>Auto-seat</Button>}
        {editable && (
          <span className="add-table">
            <select value={shape} onChange={(e) => setShape(e.target.value)} aria-label="Table shape">
              {Object.entries(TABLE_SHAPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
            <Button icon="plus" onClick={addTable}>Add table</Button>
          </span>
        )}
      </PageHead>

      <div className="seating">
        <aside className="seating-side">
          <h3>Unseated <Badge>{unseated.length}</Badge></h3>
          <input type="search" placeholder="Find a guest…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a guest" />
          <label className="check small"><input type="checkbox" checked={hideDeclined} onChange={(e) => setHideDeclined(e.target.checked)} /> Hide declined</label>
          {selectedGuest && <p className="hint">Tap a seat or table to place <strong>{fullName(guestById[selectedGuest])}</strong>.</p>}
          <ul className="unseated" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const id = e.dataTransfer.getData("text/guest"); if (id) unseat(id); }}>
            {unseated.map((g) => (
              <li key={g.id}>
                <button
                  type="button"
                  draggable={editable}
                  onDragStart={(e) => e.dataTransfer.setData("text/guest", g.id)}
                  className={`guest-chip ${selectedGuest === g.id ? "is-selected" : ""}`}
                  onClick={() => setSelectedGuest(selectedGuest === g.id ? null : g.id)}
                >
                  {fullName(g)}
                  <span className="muted small">{partyById[g.partyId]?.name !== fullName(g) ? partyById[g.partyId]?.name : ""}</span>
                </button>
              </li>
            ))}
            {!unseated.length && <li className="muted small">Everyone has a seat 🎉</li>}
          </ul>
          {editable && seatedCount > 0 && <Button variant="link" small onClick={clearAll}>Unseat everyone</Button>}
        </aside>

        <div className="floor-wrap">
          {!tables.length ? (
            <Empty icon="grid" title="No tables yet" action={editable && <Button icon="plus" onClick={addTable}>Add your first table</Button>}>
              Add tables, drag them into place, then drag guests onto seats — or let auto-seat keep households together.
            </Empty>
          ) : (
            <div className="floor" ref={floorRef} style={{ width: FLOOR.w, height: FLOOR.h }} onClick={(e) => e.target === floorRef.current && setSelectedTable(null)}>
              {tables.map((t) => {
                const pos = dragPos?.id === t.id ? dragPos : t;
                const size = tableSize(t);
                const seats = seatPositions(t);
                const atTable = guests.filter((g) => g.tableId === t.id);
                const bySeat = Object.fromEntries(atTable.map((g) => [g.seat, g]));
                return (
                  <div
                    key={t.id}
                    className={`ftable ftable-${t.shape} ${selectedTable === t.id ? "is-selected" : ""} ${atTable.length > t.seats ? "is-over" : ""}`}
                    style={{ left: pos.x, top: pos.y, width: size.w, height: size.h }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => { e.preventDefault(); const id = e.dataTransfer.getData("text/guest"); if (id) assign(id, t.id, null); }}
                    data-testid={`table-${t.name}`}
                  >
                    <div
                      className="ftable-top"
                      style={t.shape === "round" ? { width: size.r * 2, height: size.r * 2 } : { width: size.tw, height: size.th }}
                      onPointerDown={(e) => startDrag(e, t)}
                      onClick={() => { setSelectedTable(t.id); if (selectedGuest) assign(selectedGuest, t.id, null); }}
                    >
                      <strong>{t.name}</strong>
                      <span className="small">{atTable.length}/{t.seats}</span>
                    </div>
                    {seats.map((p, i) => {
                      const g = bySeat[i];
                      return (
                        <button
                          key={i}
                          type="button"
                          className={`seat ${g ? "is-taken" : ""}`}
                          style={{ left: p.x, top: p.y }}
                          title={g ? `${fullName(g)} — click to unseat` : `Seat ${i + 1}`}
                          aria-label={g ? `${fullName(g)}, ${t.name} seat ${i + 1}` : `${t.name} seat ${i + 1}, empty`}
                          draggable={!!g && editable}
                          onDragStart={(e) => g && e.dataTransfer.setData("text/guest", g.id)}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={(e) => { e.preventDefault(); e.stopPropagation(); const id = e.dataTransfer.getData("text/guest"); if (id) assign(id, t.id, i); }}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (selectedGuest) assign(selectedGuest, t.id, i);
                            else if (g && editable) unseat(g.id);
                          }}
                        >
                          {g ? initials(fullName(g)) : ""}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {table && (
          <aside className="seating-panel">
            <div className="card-head">
              <h3>{table.name}</h3>
              <IconButton icon="x" label="Close table panel" onClick={() => setSelectedTable(null)} />
            </div>
            {editable && (
              <>
                <Field label="Name"><CommitInput value={table.name} onCommit={(v) => run(() => backend.updateDoc(`weddings/${wid}/tables/${table.id}`, { name: v || table.name }))} /></Field>
                <div className="grid-2">
                  <Field label="Shape">
                    <select value={table.shape} onChange={(e) => run(() => backend.updateDoc(`weddings/${wid}/tables/${table.id}`, { shape: e.target.value }))}>
                      {Object.entries(TABLE_SHAPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                    </select>
                  </Field>
                  <Field label="Seats">
                    <input type="number" min="1" max="30" value={table.seats} onChange={(e) => {
                      const seats = Math.max(1, Math.min(30, Number(e.target.value) || 1));
                      const bumped = guests.filter((g) => g.tableId === table.id && g.seat >= seats);
                      run(() => backend.batch([
                        { type: "update", path: `weddings/${wid}/tables/${table.id}`, data: { seats } },
                        ...bumped.map((g) => ({ type: "update", path: `weddings/${wid}/guests/${g.id}`, data: { tableId: null, seat: null } })),
                      ]));
                    }} />
                  </Field>
                </div>
              </>
            )}
            <TableGuests table={table} guests={guests} inv={inv} onUnseat={editable ? unseat : null} />
            {editable && (
              <Button variant="danger" small icon="trash" onClick={async () => {
                if (!window.confirm(`Delete ${table.name}? Its guests will be unseated.`)) return;
                const seated = guests.filter((g) => g.tableId === table.id);
                await run(() => backend.batch([
                  ...seated.map((g) => ({ type: "update", path: `weddings/${wid}/guests/${g.id}`, data: { tableId: null, seat: null } })),
                  { type: "delete", path: `weddings/${wid}/tables/${table.id}` },
                ]));
                setSelectedTable(null);
              }}>Delete table</Button>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}

function mealsAt(list, inv) {
  const meals = {};
  for (const g of list) {
    const m = inv[g.partyId]?.responses?.[g.id]?.meal;
    if (m) meals[m] = (meals[m] || 0) + 1;
  }
  return meals;
}

function TableGuests({ table, guests, inv, onUnseat }) {
  const list = guests.filter((g) => g.tableId === table.id).sort((a, b) => (a.seat ?? 0) - (b.seat ?? 0));
  const meals = mealsAt(list, inv);
  return (
    <div className="table-guests">
      <ol>
        {list.map((g) => (
          <li key={g.id}>
            <span>{fullName(g)}</span>
            {onUnseat && <IconButton icon="x" label={`Unseat ${fullName(g)}`} onClick={() => onUnseat(g.id)} />}
          </li>
        ))}
      </ol>
      {!list.length && <p className="muted small">Nobody here yet.</p>}
      {Object.keys(meals).length > 0 && <p className="muted small">Meals: {Object.entries(meals).map(([m, n]) => `${n} ${m}`).join(", ")}</p>}
    </div>
  );
}

function PrintView({ tables, guests, inv, onClose }) {
  const tableName = Object.fromEntries(tables.map((t) => [t.id, t.name]));
  const seated = guests.filter((g) => g.tableId).sort((a, b) => (a.lastName || "").localeCompare(b.lastName || "") || (a.firstName || "").localeCompare(b.firstName || ""));
  return (
    <div className="print-view">
      <div className="no-print page-actions">
        <Button variant="ghost" icon="arrowLeft" onClick={onClose}>Back to chart</Button>
        <Button icon="print" onClick={() => window.print()}>Print</Button>
      </div>
      <h1>Seating by table</h1>
      <div className="print-tables">
        {tables.map((t) => {
          const list = guests.filter((g) => g.tableId === t.id).sort((a, b) => (a.seat ?? 0) - (b.seat ?? 0));
          const meals = mealsAt(list, inv);
          return (
            <section key={t.id} className="print-table">
              <h2>{t.name}</h2>
              <ol>{list.map((g) => <li key={g.id}>{fullName(g)}</li>)}</ol>
              {Object.keys(meals).length > 0 && <p className="small">{Object.entries(meals).map(([m, n]) => `${n} ${m}`).join(" · ")}</p>}
            </section>
          );
        })}
      </div>
      <h1 className="page-break">Escort cards</h1>
      <div className="escort-cards">
        {seated.map((g) => (
          <div key={g.id} className="escort-card">
            <span className="script">{fullName(g)}</span>
            <span>{tableName[g.tableId]}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
