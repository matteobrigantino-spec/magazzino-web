"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../../lib/supabaseClient";
import CameraIcon from "../../../components/CameraIcon";
import BoatArchiveModal from "../../../components/BoatArchiveModal";

/*
  BATTELLI IMBALLATI (STEP 72)

  Passaggio intermedio tra "Battelli in produzione" e "Battelli
  consegnati": un battello imballato ha gia' scaricato dalla giacenza
  parabrezza/tappezzeria/gelcoat collegati (esattamente come se fosse
  stato consegnato), ma NON risulta ancora consegnato al cliente
  (production_boats.delivered_at resta nullo finche' non si preme
  "Consegna cliente" da qui).
*/

type Boat = {
  id: string;
  progressive_no: number | null;
  order_number: string;
  model_boat: string;
  matricola: string | null;
  packed_at: string;
  packed_by: string | null;
};

function formatItDateTime(value: string) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  const hours = String(d.getHours()).padStart(2, "0");
  const minutes = String(d.getMinutes()).padStart(2, "0");
  return `${day}/${month}/${year} ${hours}:${minutes}`;
}

export default function ImballatiPage() {
  const [boats, setBoats] = useState<Boat[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [busyBoatId, setBusyBoatId] = useState("");

  const [photoCountByBoatId, setPhotoCountByBoatId] = useState<
    Record<string, number>
  >({});
  const [docCountByBoatId, setDocCountByBoatId] = useState<
    Record<string, number>
  >({});
  const [archiveBoat, setArchiveBoat] = useState<{ id: string; label: string } | null>(
    null
  );

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    setErrorMessage("");

    const { data, error } = await supabase
      .from("production_boats")
      .select("id,progressive_no,order_number,model_boat,matricola,packed_at,packed_by")
      .not("packed_at", "is", null)
      .is("delivered_at", null)
      .order("packed_at", { ascending: false });

    if (error) {
      setErrorMessage("Errore caricamento: " + error.message);
      setLoading(false);
      return;
    }

    setBoats(
      (data || []).map((row: any) => ({
        id: String(row.id),
        progressive_no:
          row.progressive_no === null || row.progressive_no === undefined
            ? null
            : Number(row.progressive_no),
        order_number: String(row.order_number || ""),
        model_boat: String(row.model_boat || ""),
        matricola: row.matricola ? String(row.matricola) : null,
        packed_at: String(row.packed_at),
        packed_by: row.packed_by ? String(row.packed_by) : null,
      }))
    );

    const [photoCountRes, docCountRes] = await Promise.all([
      supabase.from("production_boat_photos").select("boat_id"),
      supabase.from("production_boat_documents").select("boat_id"),
    ]);

    if (!photoCountRes.error) {
      const counts: Record<string, number> = {};
      (photoCountRes.data || []).forEach((row: any) => {
        const id = String(row.boat_id);
        counts[id] = (counts[id] || 0) + 1;
      });
      setPhotoCountByBoatId(counts);
    }

    if (!docCountRes.error) {
      const counts: Record<string, number> = {};
      (docCountRes.data || []).forEach((row: any) => {
        const id = String(row.boat_id);
        counts[id] = (counts[id] || 0) + 1;
      });
      setDocCountByBoatId(counts);
    }

    setLoading(false);
  }

  const filteredBoats = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return boats;
    return boats.filter((boat) =>
      [boat.order_number, boat.model_boat, boat.matricola || ""]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }, [boats, search]);

  async function undoPacking(boat: Boat) {
    setMessage("");
    setErrorMessage("");

    const confirmed = window.confirm(
      `Annullare l'imballo di ${boat.order_number} · ${boat.model_boat}?\n\nIl battello tornera' in "Battelli in produzione" e parabrezza/tappezzeria/gelcoat collegati torneranno in giacenza.`
    );

    if (!confirmed) return;

    setBusyBoatId(boat.id);

    const { error } = await supabase.rpc("undo_boat_packing", {
      p_boat_id: boat.id,
    });

    if (error) {
      setErrorMessage("Errore durante l'annullamento: " + error.message);
      setBusyBoatId("");
      return;
    }

    setMessage("Imballo annullato: il battello e' tornato in produzione.");
    setBusyBoatId("");
    await loadData();
  }

  async function deliverToCustomer(boat: Boat) {
    setMessage("");
    setErrorMessage("");

    const confirmed = window.confirm(
      `Confermi la consegna al cliente di ${boat.order_number} · ${boat.model_boat}?\n\nIl battello finira' nell'elenco dei battelli consegnati.`
    );

    if (!confirmed) return;

    setBusyBoatId(boat.id);

    const operator =
      localStorage.getItem("magazzino_display_name") ||
      localStorage.getItem("magazzino_user") ||
      "Matteo";

    const { error } = await supabase.rpc("deliver_boat_to_customer", {
      p_boat_id: boat.id,
      p_delivered_by: operator,
    });

    if (error) {
      setErrorMessage("Errore durante la consegna: " + error.message);
      setBusyBoatId("");
      return;
    }

    setBusyBoatId("");
    await loadData();
  }

  function editMatricolaDraft(boatId: string, value: string) {
    setBoats((current) =>
      current.map((boat) =>
        boat.id === boatId ? { ...boat, matricola: value } : boat
      )
    );
  }

  async function saveMatricola(boatId: string, value: string) {
    const trimmed = value.trim();

    const { error } = await supabase
      .from("production_boats")
      .update({ matricola: trimmed === "" ? null : trimmed })
      .eq("id", boatId);

    if (error) {
      setErrorMessage("Errore salvataggio matricola: " + error.message);
    }
  }

  if (loading) {
    return (
      <div className="pki-loading">
        Caricamento battelli imballati...
        <Styles />
      </div>
    );
  }

  return (
    <div className="pki-page">
      <section className="pki-hero">
        <div>
          <div className="pki-eyebrow">PRODUZIONE</div>
          <h1>Battelli imballati</h1>
          <p>
            Battelli gia&apos; imballati (giacenza gia&apos; scaricata) ma non
            ancora consegnati al cliente. Da qui si conferma la consegna
            definitiva, oppure si annulla l&apos;imballo per errore.
          </p>
        </div>

        <div className="pki-actions">
          <Link href="/produzione" className="pki-btn secondary">
            ← Produzione
          </Link>
        </div>
      </section>

      {(message || errorMessage) && (
        <div className={errorMessage ? "pki-message error" : "pki-message success"}>
          {errorMessage || message}
        </div>
      )}

      <section className="pki-card">
        <div className="pki-card-top">
          <span className="pki-count">{boats.length} imballati</span>
          <input
            type="text"
            className="pki-search"
            placeholder="Cerca per n° ordine, modello o matricola..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="pki-table-wrap">
          <table className="pki-table">
            <thead>
              <tr>
                <th>Prog.</th>
                <th>N° ordine</th>
                <th>Battello</th>
                <th>Matricola</th>
                <th>Imballato il</th>
                <th>Imballato da</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filteredBoats.length === 0 ? (
                <tr>
                  <td colSpan={7} className="pki-empty-cell">
                    {boats.length === 0
                      ? "Nessun battello imballato per ora."
                      : "Nessun risultato per questa ricerca."}
                  </td>
                </tr>
              ) : (
                filteredBoats.map((boat) => (
                  <tr
                    key={boat.id}
                    onClick={() =>
                      setArchiveBoat({
                        id: boat.id,
                        label: `${boat.order_number} · ${boat.model_boat}`,
                      })
                    }
                    className="pki-click-row"
                  >
                    <td>{boat.progressive_no ?? "—"}</td>
                    <td><span className="pki-order">{boat.order_number}</span></td>
                    <td>{boat.model_boat}</td>
                    <td className="pki-matricola-cell" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="text"
                        className="pki-matricola-input"
                        placeholder="—"
                        value={boat.matricola ?? ""}
                        onChange={(e) => editMatricolaDraft(boat.id, e.target.value)}
                        onBlur={(e) => saveMatricola(boat.id, e.target.value)}
                      />
                    </td>
                    <td>{formatItDateTime(boat.packed_at)}</td>
                    <td>{boat.packed_by || "—"}</td>
                    <td className="pki-actions-cell" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="pki-deliver-btn"
                        disabled={busyBoatId === boat.id}
                        onClick={() => deliverToCustomer(boat)}
                      >
                        {busyBoatId === boat.id ? "..." : "Consegna cliente"}
                      </button>
                      <button
                        type="button"
                        className="pki-undo-btn"
                        disabled={busyBoatId === boat.id}
                        onClick={() => undoPacking(boat)}
                      >
                        Annulla imballo
                      </button>
                      <button
                        type="button"
                        className="pki-photo-btn"
                        title="Foto e documenti battello"
                        onClick={() =>
                          setArchiveBoat({
                            id: boat.id,
                            label: `${boat.order_number} · ${boat.model_boat}`,
                          })
                        }
                      >
                        <CameraIcon />
                        {Boolean(
                          (photoCountByBoatId[boat.id] || 0) +
                            (docCountByBoatId[boat.id] || 0)
                        ) && (
                          <span className="pki-photo-badge">
                            {(photoCountByBoatId[boat.id] || 0) +
                              (docCountByBoatId[boat.id] || 0)}
                          </span>
                        )}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {archiveBoat && (
        <BoatArchiveModal
          boatId={archiveBoat.id}
          boatLabel={archiveBoat.label}
          onClose={() => setArchiveBoat(null)}
          onPhotoCountChange={(boatId, count) =>
            setPhotoCountByBoatId((current) => ({ ...current, [boatId]: count }))
          }
          onDocCountChange={(boatId, count) =>
            setDocCountByBoatId((current) => ({ ...current, [boatId]: count }))
          }
        />
      )}

      <Styles />
    </div>
  );
}

function Styles() {
  return (
    <style jsx global>{`
      .pki-page { width:100%; max-width:1400px; margin:0 auto; color:#f8fafc; }
      .pki-loading { min-height:55vh; display:grid; place-items:center; color:#8ea2ba; font-size:12px; }
      .pki-hero { padding:21px 22px; display:flex; align-items:center; justify-content:space-between; gap:18px; flex-wrap:wrap; border:1px solid rgba(217,150,20,.24); border-radius:16px; background:linear-gradient(135deg,#231a09,#190f05); }
      .pki-eyebrow { color:#f0b429; font-size:9px; font-weight:950; letter-spacing:1.45px; }
      .pki-hero h1 { margin:5px 0 0; font-size:27px; font-weight:950; letter-spacing:-.6px; }
      .pki-hero p { max-width:640px; margin:6px 0 0; color:#91a4bc; font-size:10px; line-height:1.55; }
      .pki-actions { display:flex; align-items:center; flex-wrap:wrap; gap:7px; }
      .pki-btn { min-height:38px; padding:0 12px; display:inline-flex; align-items:center; border-radius:8px; text-decoration:none; font-size:9px; font-weight:900; cursor:pointer; border:0; }
      .pki-btn.secondary { border:1px solid rgba(148,163,184,.22); background:rgba(255,255,255,.035); color:#e2e8f0; }
      .pki-message { margin-top:11px; padding:11px 13px; border-radius:9px; font-size:10px; font-weight:800; }
      .pki-message.success { border:1px solid rgba(34,197,94,.28); background:rgba(34,197,94,.08); color:#86efac; }
      .pki-message.error { border:1px solid rgba(239,68,68,.28); background:rgba(239,68,68,.08); color:#fca5a5; }
      .pki-card { margin-top:14px; padding:20px; border:1px solid rgba(148,163,184,.15); border-radius:16px; background:#0b1828; }
      .pki-card-top { display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-bottom:14px; }
      .pki-count { color:#8ea2ba; font-size:10px; font-weight:800; }
      .pki-search { min-height:38px; min-width:260px; padding:0 12px; border:1px solid rgba(148,163,184,.19); border-radius:8px; outline:none; background:#081524; color:#fff; font-size:11px; }
      .pki-table-wrap { overflow-x:auto; }
      .pki-table { width:100%; border-collapse:collapse; font-size:10.5px; }
      .pki-table th { padding:8px 10px; background:rgba(255,255,255,.03); color:#86a0bf; text-align:left; font-size:8px; font-weight:950; letter-spacing:.5px; text-transform:uppercase; white-space:nowrap; }
      .pki-table td { padding:9px 10px; border-top:1px solid rgba(148,163,184,.09); white-space:nowrap; }
      .pki-click-row { cursor:pointer; }
      .pki-click-row:hover { background:rgba(255,255,255,.025); }
      .pki-order { color:#93c5fd; font-weight:800; }
      .pki-matricola-cell { white-space:nowrap; }
      .pki-matricola-input { width:110px; min-height:30px; padding:0 8px; border:1px solid rgba(148,163,184,.19); border-radius:7px; outline:none; background:#081524; color:#fff; font-size:10.5px; font-weight:700; }
      .pki-matricola-input:focus { border-color:rgba(240,180,41,.5); }
      .pki-actions-cell { display:flex; align-items:center; gap:6px; }
      .pki-deliver-btn { min-height:30px; padding:0 11px; border:1px solid rgba(62,122,94,.32); border-radius:7px; background:rgba(62,122,94,.1); color:#3e7a5e; cursor:pointer; font-size:9px; font-weight:900; white-space:nowrap; }
      .pki-deliver-btn:hover { background:rgba(62,122,94,.18); }
      .pki-deliver-btn:disabled { opacity:.5; cursor:wait; }
      .pki-undo-btn { min-height:30px; padding:0 11px; border:1px solid rgba(239,68,68,.28); border-radius:7px; background:rgba(239,68,68,.08); color:#fca5a5; cursor:pointer; font-size:9px; font-weight:900; white-space:nowrap; }
      .pki-undo-btn:hover { background:rgba(239,68,68,.15); }
      .pki-undo-btn:disabled { opacity:.5; cursor:wait; }
      .pki-photo-btn { position:relative; min-width:30px; min-height:30px; display:inline-flex; align-items:center; justify-content:center; border:1px solid rgba(148,163,184,.22); border-radius:7px; background:rgba(255,255,255,.035); color:#cbd5f5; cursor:pointer; }
      .pki-photo-btn:hover { background:rgba(34,197,94,.12); border-color:rgba(34,197,94,.4); color:#86efac; }
      .pki-photo-badge { position:absolute; top:-6px; right:-6px; min-width:15px; height:15px; padding:0 3px; border-radius:999px; background:#4ade80; color:#04170d; font-size:8.5px; font-weight:950; display:flex; align-items:center; justify-content:center; line-height:1; }
      .pki-empty-cell { padding:30px; color:#7388a3; text-align:center; font-size:10px; white-space:normal; }
      @media(max-width:800px){ .pki-hero{align-items:stretch;flex-direction:column} .pki-search{min-width:0;flex:1} }
    `}</style>
  );
}
