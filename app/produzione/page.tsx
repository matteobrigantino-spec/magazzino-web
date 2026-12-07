"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../../lib/supabaseClient";
import { fetchCompanyLogo } from "../../lib/pdfLogo";
import CameraIcon from "../../components/CameraIcon";
import ChecklistIcon from "../../components/ChecklistIcon";
import DocumentIcon from "../../components/DocumentIcon";
import BoatPhotosModal from "../../components/BoatPhotosModal";
import BoatDocumentsModal from "../../components/BoatDocumentsModal";

type Department = {
  id: string;
  name: string;
  sort_order: number;
  active: boolean;
};

type Boat = {
  id: string;
  progressive_no: number | null;
  order_number: string;
  model_boat: string;
  hull: string;
  stringers: string;
  deck: string;
  accessories: string;
  note: string | null;
  status: string;
  created_at: string;
  completed_at: string | null;
  requested_delivery_date: string | null;
  matricola: string | null;
  delivered_at: string | null;
  delivered_by: string | null;
  packed_at: string | null;
  packed_by: string | null;
};

type Step = {
  id: string;
  boat_id: string;
  department_id: string;
  status: string;
  entered_at: string;
  started_at: string | null;
  completed_at: string | null;
  current_note: string | null;
};

type ProductionOption = {
  id: string;
  option_type: "model" | "color";
  name: string;
  active: boolean;
  sort_order: number;
};

type UpholsterySupplier = {
  id: string;
  name: string;
};

type UpholsteryItemLookup = {
  id: string;
  supplierId: string;
  description: string;
};

type UpholsteryOptionRow = {
  id: string;
  supplierId: string;
  option_type: "color" | "details_logos" | "stitching" | "quilting";
  name: string;
};

type BoatUpholsteryDraftRow = {
  key: string;
  supplierId: string;
  itemId: string;
  color: string;
  detailsLogos: string;
  stitching: string;
  quilting: string;
  note: string;
};

type BiminiSupplier = {
  id: string;
  name: string;
};

type BiminiItemLookup = {
  id: string;
  supplierId: string;
  description: string;
};

type BiminiColorOption = {
  id: string;
  supplierId: string;
  name: string;
};

type BoatBiminiDraftRow = {
  key: string;
  itemId: string;
  color: string;
  note: string;
};

const TELI_TIPI = [
  "Copriconsolle",
  "Copriseduta",
  "Copribattello",
] as const;

type TeliSupplier = {
  id: string;
  name: string;
};

type TeliItemLookup = {
  id: string;
  supplierId: string;
  description: string;
};

type TeliColorOption = {
  id: string;
  supplierId: string;
  name: string;
};

type BoatTeliDraftRow = {
  key: string;
  tipo: string;
  itemId: string;
  color: string;
  note: string;
};

function isTubolariName(name: string) {
  return name.trim().toLowerCase() === "tubolari";
}

export default function ProductionPage() {
  const router = useRouter();

  const [departments, setDepartments] = useState<Department[]>([]);
  const [boats, setBoats] = useState<Boat[]>([]);
  const [steps, setSteps] = useState<Step[]>([]);
  const [productionOptions, setProductionOptions] = useState<ProductionOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [showNew, setShowNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  const [pdfLogo, setPdfLogo] = useState("");
  const [pdfLogoLoading, setPdfLogoLoading] = useState(true);

  // Archivio foto battello (STEP 56): quante foto ci sono gia' per
  // ogni battello (per il numerino sul tasto fotocamera) e quale
  // battello ha il pannello foto aperto in questo momento.
  const [photoCountByBoatId, setPhotoCountByBoatId] = useState<
    Record<string, number>
  >({});
  const [galleryBoat, setGalleryBoat] = useState<{ id: string; label: string } | null>(
    null
  );

  // Documenti PDF battello (fatture, certificati, schede tecniche):
  // stesso concetto dell'archivio foto, ma per documenti - quanti ce ne
  // sono gia' per ogni battello e quale battello ha il pannello aperto.
  const [docCountByBoatId, setDocCountByBoatId] = useState<
    Record<string, number>
  >({});
  const [docsBoat, setDocsBoat] = useState<{ id: string; label: string } | null>(
    null
  );

  // PDF "Controllo qualita'" (collaudo finale + guida foto): si scarica
  // un battello alla volta dal bottone sulla riga, quindi il "busy" e'
  // per singolo battello (id) e non un flag unico come gli altri PDF.
  const [qcPdfBusyId, setQcPdfBusyId] = useState<string | null>(null);

  // Battelli che hanno almeno una richiesta di tappezzeria inserita
  // (indipendentemente da assegnata/in ordine/da ordinare): serve solo a
  // vedere subito in tabella a chi manca ancora l'inserimento.
  const [upholsteryBoatIds, setUpholsteryBoatIds] = useState<Set<string>>(
    new Set()
  );

  const [upholsteryPdfBusy, setUpholsteryPdfBusy] = useState(false);
  const [upholsteryPdfError, setUpholsteryPdfError] = useState("");

  // PDF "Stato Teak" (STEP 71): stesso concetto dello stato tappezzerie,
  // ma sulle richieste di production_boat_teak.
  const [teakPdfBusy, setTeakPdfBusy] = useState(false);
  const [teakPdfError, setTeakPdfError] = useState("");

  // PDF "Stato Bimini": stesso concetto dello stato tappezzerie/teak, ma
  // sulle richieste di production_boat_bimini (senza collegamento
  // all'ordine fornitore: stato semplificato assegnata/da ordinare).
  const [biminiPdfBusy, setBiminiPdfBusy] = useState(false);
  const [biminiPdfError, setBiminiPdfError] = useState("");

  // PDF "Stato Teli": stesso concetto, ma sulle richieste di
  // production_boat_teli (anche qui stato semplificato, con il campo
  // Tipo in piu' rispetto al Bimini).
  const [teliPdfBusy, setTeliPdfBusy] = useState(false);
  const [teliPdfError, setTeliPdfError] = useState("");

  // PDF riepilogo "battelli con articoli mancanti" (STEP 39): stesso
  // calcolo usato nella scheda del singolo battello, ma su tutta la
  // produzione insieme.
  const [missingSummaryPdfBusy, setMissingSummaryPdfBusy] = useState(false);
  const [missingSummaryPdfError, setMissingSummaryPdfError] = useState("");

  // PDF "elenco battelli in produzione" (STEP 65): stampa l'intera
  // tabella cosi' com'e' a schermo, una riga per battello.
  const [boatsListPdfBusy, setBoatsListPdfBusy] = useState(false);
  const [boatsListPdfError, setBoatsListPdfError] = useState("");

  // Pannello "stampa programma reparto": stessa logica gia' usata dentro
  // Verniciatura/Tubolari, richiamabile pero' direttamente da qui. Il
  // battello per il PDF si spunta uno per uno (mai un intervallo di
  // progressivi: in pratica servono sempre numeri sparsi tipo 30/35/38).
  const [printPanel, setPrintPanel] = useState<"verniciatura" | "tubolari" | null>(null);
  const [printSelected, setPrintSelected] = useState<Record<string, boolean>>({});
  const [printBusy, setPrintBusy] = useState(false);
  const [printError, setPrintError] = useState("");

  // Battelli Tubolari gia' messi in un PDF: spariscono dalla lista di
  // quelli selezionabili per il prossimo, cosi' non si ristampa per
  // sbaglio chi e' gia' stato consegnato al reparto. Mappa boat_id ->
  // data/ora di stampa; vuota (e la spunta resta invariata) finche' la
  // colonna printed_at non esiste ancora su production_tubolari.
  const [tubolariPrinted, setTubolariPrinted] = useState<Record<string, string>>({});

  // Spunta per vedere, nel pannello Tubolari, anche i battelli gia'
  // stampati in precedenza (di base restano esclusi: vedi
  // tubolariPrinted sopra). Si riazzera ogni volta che si riapre il
  // pannello, cosi' l'esclusione di default torna attiva.
  const [tubolariShowAll, setTubolariShowAll] = useState(false);

  // Stessa cosa ma per Verniciatura (e in generale qualunque reparto che
  // usi il pannello rapido): qui il "passaggio" e' il singolo step in
  // production_department_steps, quindi la mappa e' step_id -> data/ora
  // di stampa, non boat_id (un battello puo' rifare lo stesso reparto).
  const [stepsPrinted, setStepsPrinted] = useState<Record<string, string>>({});

  useEffect(() => {
    async function loadPdfLogo() {
      const { data, error } = await supabase
        .from("production_settings")
        .select("pdf_logo")
        .eq("id", 1)
        .maybeSingle();

      if (!error && data) {
        setPdfLogo(data.pdf_logo || "");
      }

      setPdfLogoLoading(false);
    }

    loadPdfLogo();
  }, []);

  /*
    STATO TAPPEZZERIE BATTELLI

    Una riga per ogni "richiesta" di tappezzeria di ogni battello
    (un battello puo' averne piu' di una). Lo stato (ASSEGNATA /
    IN ORDINE / DA ORDINARE) viene calcolato qui, allo stesso modo
    della scheda del singolo battello, guardando kit_id e le righe
    ordine collegate - non e' mai salvato in una colonna a parte.
  */
  async function downloadUpholsteryStatusPdf() {
    setUpholsteryPdfError("");
    setUpholsteryPdfBusy(true);

    try {
      if (!pdfLogo) {
        throw new Error("Carica il logo aziendale prima di scaricare il PDF.");
      }

      const { data, error } = await supabase
        .from("production_boat_upholstery")
        .select(
          "id,item_id,color,details_logos,stitching,quilting,kit_id,created_at,production_boats(order_number,model_boat,requested_delivery_date),upholstery_kits(matricola),order_items(qty,received_qty,requested_delivery_date,order_item_variants(color,details_logos,stitching,quilting,requested_delivery_date))"
        )
        .order("created_at", { ascending: true });

      if (error) throw error;

      const requirementRows = (data || []) as any[];

      if (requirementRows.length === 0) {
        throw new Error("Non ci sono ancora richieste di tappezzeria collegate a nessun battello.");
      }

      const itemIds = Array.from(
        new Set(requirementRows.map((row) => String(row.item_id)))
      );

      let itemDescriptionById: Record<string, string> = {};

      if (itemIds.length > 0) {
        const { data: itemRows } = await supabase
          .from("items")
          .select("id,description")
          .in("id", itemIds);

        (itemRows || []).forEach((item: any) => {
          itemDescriptionById[String(item.id)] = String(item.description || "");
        });
      }

      const collator = new Intl.Collator("it", { numeric: true, sensitivity: "base" });

      const { buildUpholsteryStatusPdf } = await import("../../lib/productionPdf");

      const rows = requirementRows
        .map((row) => {
          // Al massimo una riga d'ordine collegata per richiesta
          // (production_boat_upholstery.order_item_id): piu' richieste
          // possono condividere la stessa riga se la sua quantita' copre
          // piu' battelli (STEP 23).
          const orderLine = row.order_items || null;
          const isOpen =
            orderLine &&
            Number(orderLine.qty || 0) > Number(orderLine.received_qty || 0);

          // La consegna puo' essere stata messa sul singolo colore
          // (order_item_variants) invece che su tutta la riga d'ordine:
          // in quel caso vale quella.
          const matchingVariant = (orderLine?.order_item_variants || []).find(
            (variant: any) =>
              String(variant.color || "") === String(row.color || "") &&
              String(variant.details_logos || "") ===
                String(row.details_logos || "") &&
              String(variant.stitching || "") === String(row.stitching || "") &&
              String(variant.quilting || "") === String(row.quilting || "")
          );

          const orderDeliveryDate =
            matchingVariant?.requested_delivery_date ||
            orderLine?.requested_delivery_date ||
            null;

          const kitMatricola = row.upholstery_kits
            ? Number(row.upholstery_kits.matricola)
            : null;

          const status: "assegnata" | "ordine" | "da_ordinare" = row.kit_id
            ? "assegnata"
            : isOpen
              ? "ordine"
              : "da_ordinare";

          const statusInfo =
            status === "assegnata"
              ? kitMatricola
                ? `Kit N. ${kitMatricola}`
                : "Kit assegnato"
              : status === "ordine"
                ? orderDeliveryDate
                  ? `Consegna richiesta: ${formatItDate(String(orderDeliveryDate))}`
                  : "In ordine dal fornitore"
                : "-";

          return {
            boatOrderNumber: String(row.production_boats?.order_number || "-"),
            boatModel: String(row.production_boats?.model_boat || "-"),
            boatDeliveryDate: row.production_boats?.requested_delivery_date
              ? String(row.production_boats.requested_delivery_date)
              : null,
            itemDescription: itemDescriptionById[String(row.item_id)] || "-",
            color: String(row.color || ""),
            detailsLogos: String(row.details_logos || ""),
            stitching: String(row.stitching || ""),
            quilting: String(row.quilting || ""),
            status,
            statusInfo,
          };
        })
        // Ordine di stampa: prima le consegne piu' vicine (chi non ha una
        // data di consegna richiesta va in fondo), poi per N. ordine.
        .sort((a, b) => {
          if (a.boatDeliveryDate && b.boatDeliveryDate) {
            if (a.boatDeliveryDate !== b.boatDeliveryDate) {
              return a.boatDeliveryDate < b.boatDeliveryDate ? -1 : 1;
            }
          } else if (a.boatDeliveryDate || b.boatDeliveryDate) {
            return a.boatDeliveryDate ? -1 : 1;
          }
          return collator.compare(a.boatOrderNumber, b.boatOrderNumber);
        });

      const doc = buildUpholsteryStatusPdf(rows, pdfLogo, formatItDate(todayInputValue()));

      await doc.save("stato_tappezzerie_battelli.pdf", { returnPromise: true });
    } catch (error) {
      setUpholsteryPdfError(
        error instanceof Error ? error.message : "Impossibile creare il PDF. Riprova."
      );
    } finally {
      setUpholsteryPdfBusy(false);
    }
  }

  async function downloadTeakStatusPdf() {
    setTeakPdfError("");
    setTeakPdfBusy(true);

    try {
      if (!pdfLogo) {
        throw new Error("Carica il logo aziendale prima di scaricare il PDF.");
      }

      const { data, error } = await supabase
        .from("production_boat_teak")
        .select(
          "id,item_id,color,coverage,kit_id,created_at,production_boats(order_number,model_boat,requested_delivery_date),teak_kits(matricola),order_items(qty,received_qty,requested_delivery_date,order_item_variants(color,coverage,requested_delivery_date))"
        )
        .order("created_at", { ascending: true });

      if (error) throw error;

      const requirementRows = (data || []) as any[];

      if (requirementRows.length === 0) {
        throw new Error("Non ci sono ancora richieste di teak collegate a nessun battello.");
      }

      const itemIds = Array.from(
        new Set(requirementRows.map((row) => String(row.item_id)))
      );

      let itemDescriptionById: Record<string, string> = {};

      if (itemIds.length > 0) {
        const { data: itemRows } = await supabase
          .from("items")
          .select("id,description")
          .in("id", itemIds);

        (itemRows || []).forEach((item: any) => {
          itemDescriptionById[String(item.id)] = String(item.description || "");
        });
      }

      const collator = new Intl.Collator("it", { numeric: true, sensitivity: "base" });

      const { buildTeakStatusPdf } = await import("../../lib/productionPdf");

      const rows = requirementRows
        .map((row) => {
          // Al massimo una riga d'ordine collegata per richiesta
          // (production_boat_teak.order_item_id), stesso concetto della
          // tappezzeria (STEP 71 -> STEP 23).
          const orderLine = row.order_items || null;
          const isOpen =
            orderLine &&
            Number(orderLine.qty || 0) > Number(orderLine.received_qty || 0);

          // Stesso discorso della tappezzeria: la consegna puo' essere
          // stata messa sul singolo colore invece che su tutta la riga.
          const matchingVariant = (orderLine?.order_item_variants || []).find(
            (variant: any) =>
              String(variant.color || "") === String(row.color || "") &&
              String(variant.coverage || "") === String(row.coverage || "")
          );

          const orderDeliveryDate =
            matchingVariant?.requested_delivery_date ||
            orderLine?.requested_delivery_date ||
            null;

          const kitMatricola = row.teak_kits
            ? Number(row.teak_kits.matricola)
            : null;

          const status: "assegnata" | "ordine" | "da_ordinare" = row.kit_id
            ? "assegnata"
            : isOpen
              ? "ordine"
              : "da_ordinare";

          const statusInfo =
            status === "assegnata"
              ? kitMatricola
                ? `Kit N. ${kitMatricola}`
                : "Kit assegnato"
              : status === "ordine"
                ? orderDeliveryDate
                  ? `Consegna richiesta: ${formatItDate(String(orderDeliveryDate))}`
                  : "In ordine dal fornitore"
                : "-";

          const coverageLabel =
            row.coverage === "completo"
              ? "Completo"
              : row.coverage === "parziale"
                ? "Parziale"
                : String(row.coverage || "");

          return {
            boatOrderNumber: String(row.production_boats?.order_number || "-"),
            boatModel: String(row.production_boats?.model_boat || "-"),
            boatDeliveryDate: row.production_boats?.requested_delivery_date
              ? String(row.production_boats.requested_delivery_date)
              : null,
            itemDescription: itemDescriptionById[String(row.item_id)] || "-",
            color: String(row.color || ""),
            coverage: coverageLabel,
            status,
            statusInfo,
          };
        })
        // Stesso ordine di stampa della tappezzeria: prima le consegne piu'
        // vicine (chi non ha una data di consegna richiesta va in fondo),
        // poi per N. ordine.
        .sort((a, b) => {
          if (a.boatDeliveryDate && b.boatDeliveryDate) {
            if (a.boatDeliveryDate !== b.boatDeliveryDate) {
              return a.boatDeliveryDate < b.boatDeliveryDate ? -1 : 1;
            }
          } else if (a.boatDeliveryDate || b.boatDeliveryDate) {
            return a.boatDeliveryDate ? -1 : 1;
          }
          return collator.compare(a.boatOrderNumber, b.boatOrderNumber);
        });

      const doc = buildTeakStatusPdf(rows, pdfLogo, formatItDate(todayInputValue()));

      await doc.save("stato_teak_battelli.pdf", { returnPromise: true });
    } catch (error) {
      setTeakPdfError(
        error instanceof Error ? error.message : "Impossibile creare il PDF. Riprova."
      );
    } finally {
      setTeakPdfBusy(false);
    }
  }

  async function downloadBiminiStatusPdf() {
    setBiminiPdfError("");
    setBiminiPdfBusy(true);

    try {
      if (!pdfLogo) {
        throw new Error("Carica il logo aziendale prima di scaricare il PDF.");
      }

      const { data, error } = await supabase
        .from("production_boat_bimini")
        .select(
          "id,item_id,color,kit_id,created_at,production_boats(order_number,model_boat,requested_delivery_date),bimini_kits(matricola),order_items(qty,received_qty,requested_delivery_date,order_item_variants(color,requested_delivery_date))"
        )
        .order("created_at", { ascending: true });

      if (error) throw error;

      const requirementRows = (data || []) as any[];

      if (requirementRows.length === 0) {
        throw new Error("Non ci sono ancora richieste di Bimini collegate a nessun battello.");
      }

      const itemIds = Array.from(
        new Set(requirementRows.map((row) => String(row.item_id)))
      );

      let itemDescriptionById: Record<string, string> = {};

      if (itemIds.length > 0) {
        const { data: itemRows } = await supabase
          .from("items")
          .select("id,description")
          .in("id", itemIds);

        (itemRows || []).forEach((item: any) => {
          itemDescriptionById[String(item.id)] = String(item.description || "");
        });
      }

      const collator = new Intl.Collator("it", { numeric: true, sensitivity: "base" });

      const { buildBiminiStatusPdf } = await import("../../lib/productionPdf");

      const rows = requirementRows
        .map((row) => {
          // Al massimo una riga d'ordine collegata per richiesta
          // (production_boat_bimini.order_item_id), stesso concetto
          // della tappezzeria/teak (STEP 58).
          const orderLine = row.order_items || null;
          const isOpen =
            orderLine &&
            Number(orderLine.qty || 0) > Number(orderLine.received_qty || 0);

          const matchingVariant = (orderLine?.order_item_variants || []).find(
            (variant: any) => String(variant.color || "") === String(row.color || "")
          );

          const orderDeliveryDate =
            matchingVariant?.requested_delivery_date ||
            orderLine?.requested_delivery_date ||
            null;

          const kitMatricola = row.bimini_kits
            ? Number(row.bimini_kits.matricola)
            : null;

          const status: "assegnata" | "ordine" | "da_ordinare" = row.kit_id
            ? "assegnata"
            : isOpen
              ? "ordine"
              : "da_ordinare";

          const statusInfo =
            status === "assegnata"
              ? kitMatricola
                ? `Kit N. ${kitMatricola}`
                : "Kit assegnato"
              : status === "ordine"
                ? orderDeliveryDate
                  ? `Consegna richiesta: ${formatItDate(String(orderDeliveryDate))}`
                  : "In ordine dal fornitore"
                : "-";

          return {
            boatOrderNumber: String(row.production_boats?.order_number || "-"),
            boatModel: String(row.production_boats?.model_boat || "-"),
            boatDeliveryDate: row.production_boats?.requested_delivery_date
              ? String(row.production_boats.requested_delivery_date)
              : null,
            itemDescription: itemDescriptionById[String(row.item_id)] || "-",
            color: String(row.color || ""),
            status,
            statusInfo,
          };
        })
        .sort((a, b) => {
          if (a.boatDeliveryDate && b.boatDeliveryDate) {
            if (a.boatDeliveryDate !== b.boatDeliveryDate) {
              return a.boatDeliveryDate < b.boatDeliveryDate ? -1 : 1;
            }
          } else if (a.boatDeliveryDate || b.boatDeliveryDate) {
            return a.boatDeliveryDate ? -1 : 1;
          }
          return collator.compare(a.boatOrderNumber, b.boatOrderNumber);
        });

      const doc = buildBiminiStatusPdf(rows, pdfLogo, formatItDate(todayInputValue()));

      await doc.save("stato_bimini_battelli.pdf", { returnPromise: true });
    } catch (error) {
      setBiminiPdfError(
        error instanceof Error ? error.message : "Impossibile creare il PDF. Riprova."
      );
    } finally {
      setBiminiPdfBusy(false);
    }
  }

  async function downloadTeliStatusPdf() {
    setTeliPdfError("");
    setTeliPdfBusy(true);

    try {
      if (!pdfLogo) {
        throw new Error("Carica il logo aziendale prima di scaricare il PDF.");
      }

      const { data, error } = await supabase
        .from("production_boat_teli")
        .select(
          "id,item_id,tipo,color,kit_id,created_at,production_boats(order_number,model_boat,requested_delivery_date),teli_kits(matricola),order_items(qty,received_qty,requested_delivery_date,order_item_variants(color,requested_delivery_date))"
        )
        .order("created_at", { ascending: true });

      if (error) throw error;

      const requirementRows = (data || []) as any[];

      if (requirementRows.length === 0) {
        throw new Error("Non ci sono ancora richieste di Teli collegate a nessun battello.");
      }

      const itemIds = Array.from(
        new Set(requirementRows.map((row) => String(row.item_id)))
      );

      let itemDescriptionById: Record<string, string> = {};

      if (itemIds.length > 0) {
        const { data: itemRows } = await supabase
          .from("items")
          .select("id,description")
          .in("id", itemIds);

        (itemRows || []).forEach((item: any) => {
          itemDescriptionById[String(item.id)] = String(item.description || "");
        });
      }

      const collator = new Intl.Collator("it", { numeric: true, sensitivity: "base" });

      const { buildTeliStatusPdf } = await import("../../lib/productionPdf");

      const rows = requirementRows
        .map((row) => {
          // Stesso meccanismo del Bimini qui sopra (STEP 58).
          const orderLine = row.order_items || null;
          const isOpen =
            orderLine &&
            Number(orderLine.qty || 0) > Number(orderLine.received_qty || 0);

          const matchingVariant = (orderLine?.order_item_variants || []).find(
            (variant: any) => String(variant.color || "") === String(row.color || "")
          );

          const orderDeliveryDate =
            matchingVariant?.requested_delivery_date ||
            orderLine?.requested_delivery_date ||
            null;

          const kitMatricola = row.teli_kits
            ? Number(row.teli_kits.matricola)
            : null;

          const status: "assegnata" | "ordine" | "da_ordinare" = row.kit_id
            ? "assegnata"
            : isOpen
              ? "ordine"
              : "da_ordinare";

          const statusInfo =
            status === "assegnata"
              ? kitMatricola
                ? `Kit N. ${kitMatricola}`
                : "Kit assegnato"
              : status === "ordine"
                ? orderDeliveryDate
                  ? `Consegna richiesta: ${formatItDate(String(orderDeliveryDate))}`
                  : "In ordine dal fornitore"
                : "-";

          return {
            boatOrderNumber: String(row.production_boats?.order_number || "-"),
            boatModel: String(row.production_boats?.model_boat || "-"),
            boatDeliveryDate: row.production_boats?.requested_delivery_date
              ? String(row.production_boats.requested_delivery_date)
              : null,
            itemDescription: itemDescriptionById[String(row.item_id)] || "-",
            tipo: String(row.tipo || ""),
            color: String(row.color || ""),
            status,
            statusInfo,
          };
        })
        .sort((a, b) => {
          if (a.boatDeliveryDate && b.boatDeliveryDate) {
            if (a.boatDeliveryDate !== b.boatDeliveryDate) {
              return a.boatDeliveryDate < b.boatDeliveryDate ? -1 : 1;
            }
          } else if (a.boatDeliveryDate || b.boatDeliveryDate) {
            return a.boatDeliveryDate ? -1 : 1;
          }
          return collator.compare(a.boatOrderNumber, b.boatOrderNumber);
        });

      const doc = buildTeliStatusPdf(rows, pdfLogo, formatItDate(todayInputValue()));

      await doc.save("stato_teli_battelli.pdf", { returnPromise: true });
    } catch (error) {
      setTeliPdfError(
        error instanceof Error ? error.message : "Impossibile creare il PDF. Riprova."
      );
    } finally {
      setTeliPdfBusy(false);
    }
  }

  async function downloadMissingArticlesSummaryPdf() {
    setMissingSummaryPdfError("");
    setMissingSummaryPdfBusy(true);

    try {
      if (!pdfLogo) {
        throw new Error("Carica il logo aziendale prima di scaricare il PDF.");
      }

      const { computeProductionBomShortagesSummary } = await import("../../lib/bomShortage");
      const { boats, error: shortageError } = await computeProductionBomShortagesSummary();

      if (shortageError) throw new Error(shortageError);

      const { buildMissingArticlesSummaryPdf } = await import("../../lib/productionPdf");
      const { doc, filename } = buildMissingArticlesSummaryPdf({
        boats: boats.map((boat) => ({
          boatOrderNumber: boat.boatOrderNumber,
          boatModel: boat.boatModel,
          boatProgressiveNo: boat.boatProgressiveNo,
          requestedDeliveryDate: boat.requestedDeliveryDate
            ? formatItDate(boat.requestedDeliveryDate)
            : "",
          sections: boat.sections,
          totalMissingLines: boat.totalMissingLines,
          totalMissingQty: boat.totalMissingQty,
        })),
        logo: pdfLogo,
        generatedDate: formatItDate(todayInputValue()),
      });

      doc.save(filename);
    } catch (error) {
      setMissingSummaryPdfError(
        error instanceof Error ? error.message : "Impossibile creare il PDF. Riprova."
      );
    } finally {
      setMissingSummaryPdfBusy(false);
    }
  }

  async function downloadBoatsListPdf() {
    setBoatsListPdfError("");
    setBoatsListPdfBusy(true);

    try {
      if (!pdfLogo) {
        throw new Error("Carica il logo aziendale prima di scaricare il PDF.");
      }

      const { buildBoatsListPdf } = await import("../../lib/productionPdf");

      const { doc, filename } = buildBoatsListPdf({
        rows: activeBoats.map((boat) => ({
          progressiveNo: boat.progressive_no,
          orderNumber: boat.order_number,
          model: boat.model_boat,
          hull: boat.hull,
          stringers: boat.stringers,
          deck: boat.deck,
          matricola: boat.matricola || "",
          requestedDeliveryDate: boat.requested_delivery_date
            ? formatItDate(boat.requested_delivery_date)
            : "",
          upholsteryInserted: upholsteryBoatIds.has(boat.id),
          note: boat.note || "",
        })),
        logo: pdfLogo,
        generatedDate: formatItDate(todayInputValue()),
      });

      doc.save(filename);
    } catch (error) {
      setBoatsListPdfError(
        error instanceof Error ? error.message : "Impossibile creare il PDF. Riprova."
      );
    } finally {
      setBoatsListPdfBusy(false);
    }
  }

  const [orderNumber, setOrderNumber] = useState("");
  const [modelBoat, setModelBoat] = useState("");
  const [hull, setHull] = useState("");
  const [stringers, setStringers] = useState("");
  const [deck, setDeck] = useState("");
  const [accessories, setAccessories] = useState("Standard");
  const [note, setNote] = useState("");
  const [tubeColor, setTubeColor] = useState("");
  const [requestedDeliveryDate, setRequestedDeliveryDate] = useState("");

  // Distinta base (STEP 38): sezioni OPTIONAL disponibili per il modello
  // appena scelto nel form, e quelle spuntate per questo battello. Le
  // sezioni STANDARD non si scelgono: fanno sempre parte del modello.
  const [optionalBomSections, setOptionalBomSections] = useState<
    { id: string; name: string }[]
  >([]);
  const [selectedOptionalSectionIds, setSelectedOptionalSectionIds] = useState<Set<string>>(
    new Set()
  );
  const [loadingOptionalSections, setLoadingOptionalSections] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadOptionalSections() {
      if (!modelBoat) {
        setOptionalBomSections([]);
        setSelectedOptionalSectionIds(new Set());
        return;
      }

      setLoadingOptionalSections(true);

      const { data, error } = await supabase
        .from("production_bom_sections")
        .select("id,name")
        .eq("model_boat", modelBoat)
        .eq("kind", "optional")
        .order("sort_order", { ascending: true });

      if (cancelled) return;

      setOptionalBomSections(
        !error && data
          ? data.map((row: any) => ({ id: String(row.id), name: String(row.name || "") }))
          : []
      );
      setSelectedOptionalSectionIds(new Set());
      setLoadingOptionalSections(false);
    }

    loadOptionalSections();

    return () => {
      cancelled = true;
    };
  }, [modelBoat]);

  function toggleOptionalSection(sectionId: string) {
    setSelectedOptionalSectionIds((current) => {
      const next = new Set(current);
      if (next.has(sectionId)) {
        next.delete(sectionId);
      } else {
        next.add(sectionId);
      }
      return next;
    });
  }

  const [upholsterySuppliers, setUpholsterySuppliers] = useState<
    UpholsterySupplier[]
  >([]);
  const [upholsteryItemLookup, setUpholsteryItemLookup] = useState<
    UpholsteryItemLookup[]
  >([]);
  const [upholsteryOptionRows, setUpholsteryOptionRows] = useState<
    UpholsteryOptionRow[]
  >([]);
  const [tappezzeriaRows, setTappezzeriaRows] = useState<
    BoatUpholsteryDraftRow[]
  >([]);

  const [biminiSuppliers, setBiminiSuppliers] = useState<BiminiSupplier[]>([]);
  const [biminiItemLookup, setBiminiItemLookup] = useState<BiminiItemLookup[]>(
    []
  );
  const [biminiColorOptions, setBiminiColorOptions] = useState<
    BiminiColorOption[]
  >([]);
  const [biminiRows, setBiminiRows] = useState<BoatBiminiDraftRow[]>([]);
  const biminiSupplierId = biminiSuppliers[0]?.id || "";

  const [teliSuppliers, setTeliSuppliers] = useState<TeliSupplier[]>([]);
  const [teliItemLookup, setTeliItemLookup] = useState<TeliItemLookup[]>([]);
  const [teliColorOptions, setTeliColorOptions] = useState<
    TeliColorOption[]
  >([]);
  const [teliRows, setTeliRows] = useState<BoatTeliDraftRow[]>([]);
  const teliSupplierId = teliSuppliers[0]?.id || "";

  useEffect(() => {
    loadData();
    loadUpholsteryCatalog();
    loadBiminiCatalog();
    loadTeliCatalog();
  }, []);

  // Bimini - stesso principio della tappezzeria qui sopra, ma piu'
  // semplice (solo colore) e con fornitore sempre D'Amico (niente
  // scelta del fornitore nei form, a differenza della tappezzeria che
  // ne supporta piu' di uno).
  async function loadBiminiCatalog() {
    const { data: supplierRows, error: supplierError } = await supabase
      .from("suppliers")
      .select("id,name")
      .eq("bimini_enabled", true)
      .order("name", { ascending: true });

    if (supplierError || !supplierRows || supplierRows.length === 0) {
      setBiminiSuppliers([]);
      setBiminiItemLookup([]);
      setBiminiColorOptions([]);
      return;
    }

    const suppliers: BiminiSupplier[] = supplierRows.map((row: any) => ({
      id: String(row.id),
      name: String(row.name || ""),
    }));

    setBiminiSuppliers(suppliers);

    const supplierIds = suppliers.map((supplier) => supplier.id);

    const [itemsRes, optionsRes] = await Promise.all([
      supabase
        .from("items")
        .select("id,supplier_id,description")
        .in("supplier_id", supplierIds)
        .order("description", { ascending: true }),
      supabase
        .from("bimini_options")
        .select("id,supplier_id,name")
        .in("supplier_id", supplierIds)
        .eq("active", true)
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true }),
    ]);

    setBiminiItemLookup(
      (itemsRes.data || []).map((row: any) => ({
        id: String(row.id),
        supplierId: String(row.supplier_id),
        description: String(row.description || ""),
      }))
    );

    setBiminiColorOptions(
      (optionsRes.data || []).map((row: any) => ({
        id: String(row.id),
        supplierId: String(row.supplier_id),
        name: String(row.name || ""),
      }))
    );
  }

  function biminiItemsFor(supplierId: string) {
    return biminiItemLookup.filter((item) => item.supplierId === supplierId);
  }

  function biminiColorsFor(supplierId: string) {
    return biminiColorOptions.filter(
      (option) => option.supplierId === supplierId
    );
  }

  function addBiminiRow() {
    setBiminiRows((current) => [
      ...current,
      {
        key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        itemId: "",
        color: "",
        note: "",
      },
    ]);
  }

  function removeBiminiRow(key: string) {
    setBiminiRows((current) => current.filter((row) => row.key !== key));
  }

  function updateBiminiRow(key: string, patch: Partial<BoatBiminiDraftRow>) {
    setBiminiRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...patch } : row))
    );
  }

  // Teli - stesso principio di Bimini, ma raggruppa i 4 tipi rimasti
  // (Copriconsolle, Copriseduta, Copribattello) in
  // un unico modulo con un campo Tipo per riga.
  async function loadTeliCatalog() {
    const { data: supplierRows, error: supplierError } = await supabase
      .from("suppliers")
      .select("id,name")
      .eq("teli_enabled", true)
      .order("name", { ascending: true });

    if (supplierError || !supplierRows || supplierRows.length === 0) {
      setTeliSuppliers([]);
      setTeliItemLookup([]);
      setTeliColorOptions([]);
      return;
    }

    const suppliers: TeliSupplier[] = supplierRows.map((row: any) => ({
      id: String(row.id),
      name: String(row.name || ""),
    }));

    setTeliSuppliers(suppliers);

    const supplierIds = suppliers.map((supplier) => supplier.id);

    const [itemsRes, optionsRes] = await Promise.all([
      supabase
        .from("items")
        .select("id,supplier_id,description")
        .in("supplier_id", supplierIds)
        .order("description", { ascending: true }),
      supabase
        .from("teli_options")
        .select("id,supplier_id,name")
        .in("supplier_id", supplierIds)
        .eq("active", true)
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true }),
    ]);

    setTeliItemLookup(
      (itemsRes.data || []).map((row: any) => ({
        id: String(row.id),
        supplierId: String(row.supplier_id),
        description: String(row.description || ""),
      }))
    );

    setTeliColorOptions(
      (optionsRes.data || []).map((row: any) => ({
        id: String(row.id),
        supplierId: String(row.supplier_id),
        name: String(row.name || ""),
      }))
    );
  }

  function teliItemsFor(supplierId: string) {
    return teliItemLookup.filter((item) => item.supplierId === supplierId);
  }

  function teliColorsFor(supplierId: string) {
    return teliColorOptions.filter(
      (option) => option.supplierId === supplierId
    );
  }

  function addTeliRow() {
    setTeliRows((current) => [
      ...current,
      {
        key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        tipo: TELI_TIPI[0],
        itemId: "",
        color: "",
        note: "",
      },
    ]);
  }

  function removeTeliRow(key: string) {
    setTeliRows((current) => current.filter((row) => row.key !== key));
  }

  function updateTeliRow(key: string, patch: Partial<BoatTeliDraftRow>) {
    setTeliRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...patch } : row))
    );
  }

  async function loadUpholsteryCatalog() {
    const { data: supplierRows, error: supplierError } = await supabase
      .from("suppliers")
      .select("id,name")
      .eq("upholstery_enabled", true)
      .order("name", { ascending: true });

    if (supplierError || !supplierRows || supplierRows.length === 0) {
      setUpholsterySuppliers([]);
      setUpholsteryItemLookup([]);
      setUpholsteryOptionRows([]);
      return;
    }

    const suppliers: UpholsterySupplier[] = supplierRows.map((row: any) => ({
      id: String(row.id),
      name: String(row.name || ""),
    }));

    setUpholsterySuppliers(suppliers);

    const supplierIds = suppliers.map((supplier) => supplier.id);

    const [itemsRes, optionsRes] = await Promise.all([
      supabase
        .from("items")
        .select("id,supplier_id,description")
        .in("supplier_id", supplierIds)
        .order("description", { ascending: true }),
      supabase
        .from("upholstery_options")
        .select("id,supplier_id,option_type,name")
        .in("supplier_id", supplierIds)
        .eq("active", true)
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true }),
    ]);

    setUpholsteryItemLookup(
      (itemsRes.data || []).map((row: any) => ({
        id: String(row.id),
        supplierId: String(row.supplier_id),
        description: String(row.description || ""),
      }))
    );

    setUpholsteryOptionRows(
      (optionsRes.data || []).map((row: any) => ({
        id: String(row.id),
        supplierId: String(row.supplier_id),
        option_type: String(
          row.option_type
        ) as UpholsteryOptionRow["option_type"],
        name: String(row.name || ""),
      }))
    );
  }

  function upholsteryItemsFor(supplierId: string) {
    return upholsteryItemLookup.filter(
      (item) => item.supplierId === supplierId
    );
  }

  function upholsteryOptionsFor(
    supplierId: string,
    type: UpholsteryOptionRow["option_type"]
  ) {
    return upholsteryOptionRows.filter(
      (option) =>
        option.supplierId === supplierId && option.option_type === type
    );
  }

  function addTappezzeriaRow() {
    setTappezzeriaRows((current) => [
      ...current,
      {
        key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        supplierId: upholsterySuppliers[0]?.id || "",
        itemId: "",
        color: "",
        detailsLogos: "",
        stitching: "",
        quilting: "",
        note: "",
      },
    ]);
  }

  function removeTappezzeriaRow(key: string) {
    setTappezzeriaRows((current) =>
      current.filter((row) => row.key !== key)
    );
  }

  function updateTappezzeriaRow(
    key: string,
    patch: Partial<BoatUpholsteryDraftRow>
  ) {
    setTappezzeriaRows((current) =>
      current.map((row) =>
        row.key === key ? { ...row, ...patch } : row
      )
    );
  }

  async function loadData() {
    setLoading(true);
    setErrorMessage("");

    const [depRes, boatRes, stepRes, optionsRes, upholsteryRes] = await Promise.all([
      supabase
        .from("production_departments")
        .select("id,name,sort_order,active")
        .order("sort_order", { ascending: true }),
      supabase
        .from("production_boats")
        .select("id,progressive_no,order_number,model_boat,hull,stringers,deck,accessories,note,status,created_at,completed_at,requested_delivery_date,matricola,delivered_at,delivered_by,packed_at,packed_by")
        .order("requested_delivery_date", { ascending: true, nullsFirst: false })
        .order("created_at", { ascending: true }),
      supabase
        .from("production_department_steps")
        .select("id,boat_id,department_id,status,entered_at,started_at,completed_at,current_note"),
      supabase
        .from("production_options")
        .select("id,option_type,name,active,sort_order")
        .eq("active", true)
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true }),
      supabase.from("production_boat_upholstery").select("boat_id"),
    ]);

    // Conteggio foto per battello (STEP 56): sola lettura, serve solo
    // per il numerino sul tasto fotocamera. Se la tabella non esiste
    // ancora su Supabase la query fallisce da sola e i conteggi
    // restano semplicemente a zero, senza bloccare il resto.
    const photoCountRes = await supabase.from("production_boat_photos").select("boat_id");
    if (!photoCountRes.error) {
      const counts: Record<string, number> = {};
      (photoCountRes.data || []).forEach((row: any) => {
        const id = String(row.boat_id);
        counts[id] = (counts[id] || 0) + 1;
      });
      setPhotoCountByBoatId(counts);
    }

    // Stesso conteggio ma per i documenti PDF del battello: se la
    // tabella non esiste ancora su Supabase i conteggi restano a zero,
    // senza bloccare il resto.
    const docCountRes = await supabase
      .from("production_boat_documents")
      .select("boat_id");
    if (!docCountRes.error) {
      const docCounts: Record<string, number> = {};
      (docCountRes.data || []).forEach((row: any) => {
        const id = String(row.boat_id);
        docCounts[id] = (docCounts[id] || 0) + 1;
      });
      setDocCountByBoatId(docCounts);
    }

    // Separate dalle altre: finche' su Supabase non esistono ancora le
    // colonne printed_at (vanno aggiunte a mano una volta sola), queste
    // query falliscono da sole senza bloccare il resto della pagina - le
    // liste "gia' stampati" restano semplicemente vuote fino ad allora.
    const [tubPrintedRes, stepPrintedRes] = await Promise.all([
      supabase.from("production_tubolari").select("boat_id,printed_at"),
      supabase.from("production_department_steps").select("id,printed_at"),
    ]);
    setTubolariPrinted(
      tubPrintedRes.error
        ? {}
        : Object.fromEntries(
            (tubPrintedRes.data || [])
              .filter((row: any) => row.printed_at)
              .map((row: any) => [String(row.boat_id), String(row.printed_at)])
          )
    );
    setStepsPrinted(
      stepPrintedRes.error
        ? {}
        : Object.fromEntries(
            (stepPrintedRes.data || [])
              .filter((row: any) => row.printed_at)
              .map((row: any) => [String(row.id), String(row.printed_at)])
          )
    );

    const firstError =
      depRes.error || boatRes.error || stepRes.error || optionsRes.error;

    if (firstError) {
      setErrorMessage("Errore caricamento produzione: " + firstError.message);
      setLoading(false);
      return;
    }

    setDepartments(
      (depRes.data || []).map((row: any) => ({
        id: String(row.id),
        name: String(row.name || ""),
        sort_order: Number(row.sort_order || 0),
        active: row.active !== false,
      }))
    );

    setBoats(
      (boatRes.data || []).map((row: any) => ({
        id: String(row.id),
        progressive_no:
          row.progressive_no === null || row.progressive_no === undefined
            ? null
            : Number(row.progressive_no),
        order_number: String(row.order_number || ""),
        model_boat: String(row.model_boat || ""),
        hull: String(row.hull || ""),
        stringers: String(row.stringers || ""),
        deck: String(row.deck || ""),
        accessories: String(row.accessories || ""),
        note: row.note ? String(row.note) : null,
        status: String(row.status || ""),
        created_at: String(row.created_at || ""),
        completed_at: row.completed_at ? String(row.completed_at) : null,
        requested_delivery_date: row.requested_delivery_date
          ? String(row.requested_delivery_date)
          : null,
        matricola: row.matricola ? String(row.matricola) : null,
        delivered_at: row.delivered_at ? String(row.delivered_at) : null,
        delivered_by: row.delivered_by ? String(row.delivered_by) : null,
        packed_at: row.packed_at ? String(row.packed_at) : null,
        packed_by: row.packed_by ? String(row.packed_by) : null,
      }))
    );

    setSteps(
      (stepRes.data || []).map((row: any) => ({
        id: String(row.id),
        boat_id: String(row.boat_id),
        department_id: String(row.department_id),
        status: String(row.status || ""),
        entered_at: String(row.entered_at || ""),
        started_at: row.started_at ? String(row.started_at) : null,
        completed_at: row.completed_at ? String(row.completed_at) : null,
        current_note: row.current_note ? String(row.current_note) : null,
      }))
    );

    setProductionOptions(
      (optionsRes.data || []).map((row: any) => ({
        id: String(row.id),
        option_type: String(row.option_type) as "model" | "color",
        name: String(row.name || ""),
        active: row.active !== false,
        sort_order: Number(row.sort_order || 0),
      }))
    );

    setUpholsteryBoatIds(
      new Set(
        (upholsteryRes.data || []).map((row: any) => String(row.boat_id))
      )
    );

    setLoading(false);
  }

  const modelOptions = useMemo(
    () => productionOptions.filter((option) => option.option_type === "model"),
    [productionOptions]
  );

  const colorOptions = useMemo(
    () => productionOptions.filter((option) => option.option_type === "color"),
    [productionOptions]
  );

  // Un battello resta in "Battelli in produzione" finche' non viene
  // consegnato al cliente (delivered_at), anche se lo stato interno e'
  // gia' passato a "completed" (tutti i reparti finiti): cosi' non si
  // perde mai di vista un battello finito ma non ancora consegnato.
  // Solo i battelli annullati ("cancelled") restano fuori.
  const activeBoats = useMemo(
    () =>
      boats.filter(
        (boat) => boat.status !== "cancelled" && !boat.delivered_at && !boat.packed_at
      ),
    [boats]
  );

  /*
    URGENZA CONSEGNA
    Non e' piu' legata allo "stato" del battello (concetto eliminato),
    solo alla data di consegna richiesta rispetto a oggi: serve per dare
    un colpo d'occhio immediato in tabella e nella striscia di riepilogo
    dell'intestazione.
  */
  function deliveryUrgency(value: string | null): "overdue" | "soon" | null {
    if (!value) return null;
    const target = new Date(value);
    if (Number.isNaN(target.getTime())) return null;
    target.setHours(0, 0, 0, 0);
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const diffDays = Math.round((target.getTime() - now.getTime()) / 86400000);
    if (diffDays < 0) return "overdue";
    if (diffDays <= 7) return "soon";
    return null;
  }

  const heroStats = activeBoats.reduce(
    (acc, boat) => {
      const urgency = deliveryUrgency(boat.requested_delivery_date);
      if (urgency === "overdue") acc.overdue += 1;
      else if (urgency === "soon") acc.soon += 1;
      return acc;
    },
    { overdue: 0, soon: 0 }
  );

  // C'e' piu' di un reparto il cui nome contiene "verniciatura" (es. il
  // vecchio "Verniciatura", disattivato, e quello davvero usato oggi,
  // "Verniciatura resina") - va preso quello ATTIVO, altrimenti "find"
  // si fermava al primo per ordine e restava sempre su quello disattivato
  // e vuoto, anche se i battelli passavano regolarmente da quello vero.
  const verniciaturaDept = useMemo(() => {
    const matches = departments.filter((dep) =>
      dep.name.trim().toLowerCase().includes("verniciatura")
    );
    return matches.find((dep) => dep.active) || matches[0] || null;
  }, [departments]);

  const tubolariDept = useMemo(
    () => departments.find((dep) => isTubolariName(dep.name)) || null,
    [departments]
  );

  // Battelli selezionabili per il pannello di stampa aperto (Tubolari o
  // Verniciatura). Stessa logica di filtro gia' usata per costruire il
  // PDF, ma calcolata qui cosi' la lista si puo' spuntare a mano.
  const printCandidateRows = useMemo(() => {
    if (!printPanel) return [];
    const dept = printPanel === "tubolari" ? tubolariDept : verniciaturaDept;
    if (!dept) return [];

    const list = printPanel === "tubolari"
      ? activeBoats
          .filter((boat) => tubolariShowAll || !tubolariPrinted[boat.id])
          .map((boat) => ({
            boat,
            step: steps.find((s) => s.boat_id === boat.id && s.department_id === dept.id) || null,
          }))
      : // Qui li vuole vedere davvero tutti, senza nessuna esclusione: ne'
        // per stato del passaggio in reparto, ne' per gia' stampato (a
        // differenza di Tubolari, dove l'esclusione dei gia' stampati resta).
        activeBoats.map((boat) => ({
          boat,
          step:
            steps.find(
              (s) => s.boat_id === boat.id && s.department_id === dept.id
            ) || null,
        }));

    // Ordinati per data di consegna richiesta (come nel PDF): prima le
    // consegne piu' vicine, chi non ha una data va in fondo; a parita'
    // di data (o assenza), per progressivo.
    return [...list].sort((a, b) => {
      const ad = a.boat.requested_delivery_date;
      const bd = b.boat.requested_delivery_date;
      if (ad && bd) {
        if (ad !== bd) return ad < bd ? -1 : 1;
      } else if (ad || bd) {
        return ad ? -1 : 1;
      }
      return (a.boat.progressive_no ?? Infinity) - (b.boat.progressive_no ?? Infinity);
    });
  }, [
    printPanel,
    tubolariDept,
    verniciaturaDept,
    activeBoats,
    steps,
    boats,
    tubolariPrinted,
    tubolariShowAll,
    stepsPrinted,
  ]);

  // Ogni apertura del pannello riparte con tutti spuntati (cosi' "tutti i
  // battelli" resta a zero click), poi l'utente toglie la spunta a chi
  // non gli serve.
  useEffect(() => {
    setPrintSelected(
      Object.fromEntries(printCandidateRows.map((row) => [row.boat.id, true]))
    );
  }, [printCandidateRows]);

  function openPrintPanel(kind: "verniciatura" | "tubolari") {
    setPrintError("");
    setTubolariShowAll(false);
    setPrintPanel((current) => (current === kind ? null : kind));
  }

  async function generateDeptPdf() {
    if (!printPanel) return;

    setPrintError("");

    const dept = printPanel === "tubolari" ? tubolariDept : verniciaturaDept;

    if (!dept) {
      setPrintError(
        `Reparto ${printPanel === "tubolari" ? "Tubolari" : "Verniciatura"} non trovato. Crealo da "Gestisci reparti".`
      );
      return;
    }

    const rows = printCandidateRows.filter((row) => printSelected[row.boat.id]);

    if (rows.length === 0) {
      setPrintError("Seleziona almeno un battello prima di generare il PDF.");
      return;
    }

    setPrintBusy(true);

    try {
      const isTub = printPanel === "tubolari";
      let tubMap: Record<
        string,
        { tube_color: string; tube_done: boolean; tube_mount_done: boolean }
      > = {};

      if (isTub) {
        const { data } = await supabase
          .from("production_tubolari")
          .select("boat_id,tube_color,tube_done,tube_mount_done");

        tubMap = Object.fromEntries(
          (data || []).map((row: any) => [
            String(row.boat_id),
            {
              tube_color: String(row.tube_color || ""),
              tube_done: Boolean(row.tube_done),
              tube_mount_done: Boolean(row.tube_mount_done),
            },
          ])
        );
      }

      const companyLogo = await fetchCompanyLogo();
      const operator =
        localStorage.getItem("magazzino_display_name") ||
        localStorage.getItem("magazzino_user") ||
        "Matteo";

      const { buildDepartmentProgramPdf } = await import("../../lib/productionPdf");

      const { doc, filename } = buildDepartmentProgramPdf({
        departmentName: dept.name,
        isTubolari: isTub,
        rows,
        tubolariMap: tubMap,
        companyLogo,
        operator,
      });

      await doc.save(filename, { returnPromise: true });

      // Tubolari: segna i battelli appena stampati cosi' spariscono dalla
      // lista di quelli selezionabili per il prossimo PDF. Se la colonna
      // printed_at non esiste ancora su Supabase l'upsert fallisce da solo
      // e il PDF resta comunque generato - semplicemente non sparisce.
      if (isTub) {
        const now = new Date().toISOString();
        const upsertRows = rows.map((row) => ({
          boat_id: row.boat.id,
          tube_color: tubMap[row.boat.id]?.tube_color || "",
          tube_done: tubMap[row.boat.id]?.tube_done || false,
          tube_mount_done: tubMap[row.boat.id]?.tube_mount_done || false,
          printed_at: now,
        }));
        const { error: markError } = await supabase
          .from("production_tubolari")
          .upsert(upsertRows, { onConflict: "boat_id" });

        if (!markError) {
          setTubolariPrinted((current) => {
            const next = { ...current };
            rows.forEach((row) => {
              next[row.boat.id] = now;
            });
            return next;
          });
        }
      } else {
        // Verniciatura (e in generale gli altri reparti col pannello
        // rapido): stessa idea, ma la spunta va sullo step in reparto, non
        // sul battello - un passaggio gia' stampato non si ripropone.
        const now = new Date().toISOString();
        const stepIds = rows.map((row) => row.step?.id).filter(Boolean) as string[];
        if (stepIds.length > 0) {
          const { error: markError } = await supabase
            .from("production_department_steps")
            .update({ printed_at: now })
            .in("id", stepIds);

          if (!markError) {
            setStepsPrinted((current) => {
              const next = { ...current };
              stepIds.forEach((id) => {
                next[id] = now;
              });
              return next;
            });
          }
        }
      }

      setPrintPanel(null);
    } catch (error) {
      setPrintError(
        error instanceof Error ? error.message : "Impossibile creare il PDF. Riprova."
      );
    } finally {
      setPrintBusy(false);
    }
  }

  // Numero progressivo: non e' piu' assegnato in automatico, si inserisce
  // a mano (qui o dentro il reparto) solo quando serve per stampare il
  // programma di reparto in PDF.
  function editProgressiveDraft(boatId: string, value: string) {
    const parsed = value.trim() === "" ? null : Number(value);
    setBoats((current) =>
      current.map((boat) =>
        boat.id === boatId ? { ...boat, progressive_no: parsed } : boat
      )
    );
  }

  async function saveProgressive(boatId: string, value: string) {
    const trimmed = value.trim();
    const parsed = trimmed === "" ? null : Number(trimmed);

    if (parsed !== null && (!Number.isFinite(parsed) || parsed <= 0)) {
      return;
    }

    await supabase
      .from("production_boats")
      .update({ progressive_no: parsed })
      .eq("id", boatId);
  }

  // Matricola: testo libero, stesso pattern del progressivo (si scrive
  // qui in tabella, si salva quando si esce dal campo).
  function editMatricolaDraft(boatId: string, value: string) {
    setBoats((current) =>
      current.map((boat) =>
        boat.id === boatId ? { ...boat, matricola: value } : boat
      )
    );
  }

  async function saveMatricola(boatId: string, value: string) {
    const trimmed = value.trim();

    await supabase
      .from("production_boats")
      .update({ matricola: trimmed === "" ? null : trimmed })
      .eq("id", boatId);
  }

  async function packBoat(boatId: string, boatLabel: string) {
    const confirmed = window.confirm(
      `Confermi che ${boatLabel} e' stato imballato?\n\n` +
        "Il battello uscira' da \"Battelli in produzione\" e finira' tra gli \"Imballati\": " +
        "parabrezza, kit tappezzeria e gelcoat collegati verranno scaricati dalla giacenza " +
        "esattamente come alla consegna cliente, ma il battello NON risultera' ancora consegnato al cliente."
    );

    if (!confirmed) return;

    const operator =
      localStorage.getItem("magazzino_display_name") ||
      localStorage.getItem("magazzino_user") ||
      "Matteo";

    const { error } = await supabase.rpc("pack_boat", {
      p_boat_id: boatId,
      p_packed_by: operator,
    });

    if (error) {
      setErrorMessage("Errore durante l'imballo: " + error.message);
      return;
    }

    await loadData();
  }

  async function downloadQualityControlPdf(boat: Boat) {
    setErrorMessage("");
    setQcPdfBusyId(boat.id);

    try {
      if (!pdfLogo) {
        throw new Error("Carica il logo aziendale prima di scaricare il PDF.");
      }

      const { buildQualityControlPdf } = await import("../../lib/productionPdf");

      const { doc, filename } = buildQualityControlPdf({
        boatOrderNumber: boat.order_number,
        boatModel: boat.model_boat,
        boatMatricola: boat.matricola || "",
        boatProgressiveNo: boat.progressive_no,
        logo: pdfLogo,
        generatedDate: formatItDate(todayInputValue()),
      });

      await doc.save(filename, { returnPromise: true });
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Impossibile creare il PDF. Riprova."
      );
    } finally {
      setQcPdfBusyId(null);
    }
  }

  async function createBoat() {
    setMessage("");
    setErrorMessage("");

    if (!orderNumber.trim() || !modelBoat.trim()) {
      setErrorMessage("Numero d'ordine e Modello battello sono obbligatori.");
      return;
    }

    if (!hull || !stringers || !deck) {
      setErrorMessage("Seleziona il colore di Carena, Ragno/Longheroni e Coperta.");
      return;
    }

    setSaving(true);

    const operator =
      localStorage.getItem("magazzino_display_name") ||
      localStorage.getItem("magazzino_user") ||
      "Matteo";

    const { data: newBoatId, error } = await supabase.rpc("create_production_boat", {
      p_progressive_no: null,
      p_order_number: orderNumber.trim(),
      p_model_boat: modelBoat.trim(),
      p_hull: hull.trim(),
      p_stringers: stringers.trim(),
      p_deck: deck.trim(),
      p_accessories: accessories.trim(),
      p_note: note.trim() || null,
      p_created_by: operator,
      p_requested_delivery_date: requestedDeliveryDate || null,
    });

    if (error) {
      setErrorMessage("Errore creazione battello: " + error.message);
      setSaving(false);
      return;
    }

    // Colore tubolare opzionale: se indicato subito, crea gia' la scheda
    // che vedra' solo il reparto Tubolari (gli altri reparti non la vedono).
    if (tubeColor.trim() && newBoatId) {
      await supabase
        .from("production_tubolari")
        .upsert(
          { boat_id: newBoatId, tube_color: tubeColor.trim() },
          { onConflict: "boat_id" }
        );
    }

    /*
      TAPPEZZERIA (facoltativa)

      Il battello e' gia' sicuro (creato sopra). Ogni riga tappezzeria
      compilata diventa una "richiesta" collegata al battello: se in
      giacenza c'e' gia' un kit che corrisponde ESATTAMENTE (stesso
      articolo, colore, dettagli, cucitura, trapuntatura), o se c'e'
      gia' una riga d'ordine aperta per lo stesso fornitore/articolo,
      va assegnato in automatico per priorita' di consegna tra TUTTI i
      battelli in attesa (non necessariamente questo appena creato:
      un altro battello con consegna piu' vicina puo' avere la
      precedenza, come dalla scheda del singolo battello).
    */
    const validTappezzeriaRows = tappezzeriaRows.filter(
      (row) =>
        row.supplierId &&
        row.itemId &&
        row.color &&
        row.detailsLogos &&
        row.stitching &&
        row.quilting
    );

    if (validTappezzeriaRows.length > 0 && newBoatId) {
      for (const row of validTappezzeriaRows) {
        try {
          const { data: inserted, error: insertError } = await supabase
            .from("production_boat_upholstery")
            .insert({
              boat_id: newBoatId,
              supplier_id: row.supplierId,
              item_id: row.itemId,
              color: row.color,
              details_logos: row.detailsLogos,
              stitching: row.stitching,
              quilting: row.quilting,
              note: row.note.trim() || null,
            })
            .select("id")
            .single();

          if (insertError || !inserted) continue;

          const { data: stockMatch } = await supabase
            .from("upholstery_kits")
            .select("id")
            .eq("supplier_id", row.supplierId)
            .eq("item_id", row.itemId)
            .eq("status", "stock")
            .eq("color", row.color)
            .eq("details_logos", row.detailsLogos)
            .eq("stitching", row.stitching)
            .eq("quilting", row.quilting)
            .limit(1)
            .maybeSingle();

          if (stockMatch?.id) {
            // Kit identico gia' in giacenza: va al battello con la
            // consegna richiesta piu' vicina tra tutti quelli in attesa
            // dello stesso articolo (non necessariamente questo appena
            // inserito).
            try {
              await supabase.rpc("assign_stock_kit_by_priority", {
                p_kit_id: stockMatch.id,
              });
            } catch (priorityError) {
              console.error(
                "Errore assegnazione automatica kit in giacenza:",
                priorityError
              );
            }
          } else {
            // Nessun kit identico in giacenza: prova ad abbinare in
            // automatico una riga d'ordine gia' aperta per lo stesso
            // fornitore + articolo, per priorita' di consegna.
            try {
              await supabase.rpc("sync_upholstery_order_links", {
                p_supplier_id: row.supplierId,
                p_item_id: row.itemId,
              });
            } catch (syncError) {
              console.error(
                "Errore abbinamento automatico tappezzeria:",
                syncError
              );
            }
          }
        } catch (tappezzeriaError) {
          console.error(
            "Errore collegamento tappezzeria battello:",
            tappezzeriaError
          );
        }
      }
    }

    const tappezzeriaSuffix =
      validTappezzeriaRows.length > 0
        ? ` Tappezzeria: collegamento automatico per priorita' di consegna tentato su ${validTappezzeriaRows.length} richiest${validTappezzeriaRows.length === 1 ? "a" : "e"} (vedi scheda battello per lo stato).`
        : "";

    /*
      BIMINI (facoltativa)

      Stesso principio della tappezzeria qui sopra: ogni riga diventa
      una richiesta collegata al battello. Se in giacenza c'e' gia' un
      kit identico (stesso articolo e colore) viene assegnato subito a
      QUESTO battello - qui non esiste ancora, a differenza della
      tappezzeria, un abbinamento per priorita' tra piu' battelli in
      attesa ne' il collegamento con gli ordini aperti.
    */
    const validBiminiRows = biminiRows.filter(
      (row) => row.itemId && row.color
    );

    if (validBiminiRows.length > 0 && newBoatId && biminiSupplierId) {
      for (const row of validBiminiRows) {
        try {
          const { data: inserted, error: insertError } = await supabase
            .from("production_boat_bimini")
            .insert({
              boat_id: newBoatId,
              supplier_id: biminiSupplierId,
              item_id: row.itemId,
              color: row.color,
              note: row.note.trim() || null,
            })
            .select("id")
            .single();

          if (insertError || !inserted) continue;

          const { data: stockMatch } = await supabase
            .from("bimini_kits")
            .select("id")
            .eq("supplier_id", biminiSupplierId)
            .eq("item_id", row.itemId)
            .eq("status", "stock")
            .eq("color", row.color)
            .limit(1)
            .maybeSingle();

          if (stockMatch?.id) {
            try {
              await supabase.rpc("assign_bimini_kit_to_boat", {
                p_kit_id: stockMatch.id,
                p_boat_bimini_id: inserted.id,
              });
            } catch (assignError) {
              console.error(
                "Errore assegnazione automatica kit Bimini:",
                assignError
              );
            }
          }
        } catch (biminiError) {
          console.error("Errore collegamento Bimini battello:", biminiError);
        }
      }
    }

    const biminiSuffix =
      validBiminiRows.length > 0
        ? ` Bimini: ${validBiminiRows.length} richiest${validBiminiRows.length === 1 ? "a" : "e"} collegat${validBiminiRows.length === 1 ? "a" : "e"} (vedi scheda battello per lo stato).`
        : "";

    const validTeliRows = teliRows.filter(
      (row) => row.tipo && row.itemId && row.color
    );

    if (validTeliRows.length > 0 && newBoatId && teliSupplierId) {
      for (const row of validTeliRows) {
        try {
          const { data: inserted, error: insertError } = await supabase
            .from("production_boat_teli")
            .insert({
              boat_id: newBoatId,
              supplier_id: teliSupplierId,
              item_id: row.itemId,
              tipo: row.tipo,
              color: row.color,
              note: row.note.trim() || null,
            })
            .select("id")
            .single();

          if (insertError || !inserted) continue;

          const { data: stockMatch } = await supabase
            .from("teli_kits")
            .select("id")
            .eq("supplier_id", teliSupplierId)
            .eq("item_id", row.itemId)
            .eq("tipo", row.tipo)
            .eq("status", "stock")
            .eq("color", row.color)
            .limit(1)
            .maybeSingle();

          if (stockMatch?.id) {
            try {
              await supabase.rpc("assign_teli_kit_to_boat", {
                p_kit_id: stockMatch.id,
                p_boat_teli_id: inserted.id,
              });
            } catch (assignError) {
              console.error(
                "Errore assegnazione automatica kit Teli:",
                assignError
              );
            }
          }
        } catch (teliError) {
          console.error("Errore collegamento Teli battello:", teliError);
        }
      }
    }

    const teliSuffix =
      validTeliRows.length > 0
        ? ` Teli: ${validTeliRows.length} richiest${validTeliRows.length === 1 ? "a" : "e"} collegat${validTeliRows.length === 1 ? "a" : "e"} (vedi scheda battello per lo stato).`
        : "";

    /*
      DISTINTA BASE - SEZIONI OPTIONAL SCELTE (STEP 38)

      Si salvano subito le sezioni optional spuntate nel form, cosi'
      restano collegate a questo battello (le sezioni standard del
      modello si applicano sempre, non serve salvarle).
    */
    if (newBoatId && selectedOptionalSectionIds.size > 0) {
      try {
        await supabase.from("production_boat_bom_sections").insert(
          Array.from(selectedOptionalSectionIds).map((sectionId) => ({
            boat_id: newBoatId,
            section_id: sectionId,
          }))
        );
      } catch (bomSectionsError) {
        console.error("Errore salvataggio sezioni optional:", bomSectionsError);
      }
    }

    /*
      ARTICOLI MANCANTI (STEP 38)

      Si controlla subito la distinta base del battello (sezioni
      standard del modello + sezioni optional appena scelte): per
      ogni articolo a catalogo la cui giacenza e' inferiore alla
      quantita' richiesta, si scarica un PDF. E' un controllo di
      sola lettura su items.stock: non crea nessuna richiesta, non
      assegna nulla, non tocca mai la giacenza. Se qualcosa va storto
      qui il battello resta comunque creato regolarmente (si puo'
      sempre ristampare lo stesso PDF dalla scheda del battello).
    */
    let missingArticlesSuffix = "";
    if (newBoatId) {
      try {
        const { computeBoatBomShortages } = await import("../../lib/bomShortage");
        const { sections, error: shortageError } = await computeBoatBomShortages(newBoatId);

        if (shortageError) throw new Error(shortageError);

        const totalMissing = sections.reduce((sum, section) => sum + section.rows.length, 0);

        if (totalMissing > 0) {
          const { buildMissingArticlesPdf } = await import("../../lib/productionPdf");
          const { doc, filename } = buildMissingArticlesPdf({
            boatOrderNumber: orderNumber.trim(),
            boatModel: modelBoat.trim(),
            boatProgressiveNo: null,
            requestedDeliveryDate: formatItDate(requestedDeliveryDate),
            sections,
            logo: pdfLogo,
            generatedDate: formatItDate(todayInputValue()),
          });
          doc.save(filename);
          missingArticlesSuffix = ` Attenzione: ${totalMissing} articol${
            totalMissing === 1 ? "o" : "i"
          } della distinta base risult${
            totalMissing === 1 ? "a" : "ano"
          } senza giacenza sufficiente, tenendo conto degli altri battelli in produzione (PDF scaricato).`;
        }
      } catch (missingArticlesError) {
        console.error("Errore controllo articoli mancanti:", missingArticlesError);
      }
    }

    setMessage(
      `Ordine ${orderNumber.trim()} inserito in produzione.${tappezzeriaSuffix}${biminiSuffix}${teliSuffix}${missingArticlesSuffix}`
    );
    setOrderNumber("");
    setModelBoat("");
    setHull("");
    setStringers("");
    setDeck("");
    setAccessories("Standard");
    setNote("");
    setTubeColor("");
    setTappezzeriaRows([]);
    setBiminiRows([]);
    setTeliRows([]);
    setRequestedDeliveryDate("");
    setShowNew(false);
    setSaving(false);
    await loadData();
  }

  if (loading) {
    return (
      <div className="prod-loading">
        Caricamento Produzione...
        <Styles />
      </div>
    );
  }

  return (
    <div className="prod-page">
      <section className="prod-hero">
        <div className="prod-hero-top">
          <div>
            <div className="prod-eyebrow">CONTROLLO PRODUZIONE</div>
            <h1>Produzione</h1>
            <p>
              Segui ogni battello con lo stesso Numero d&apos;Ordine dal primo
              reparto fino al completamento.
            </p>
          </div>

          <div className="prod-actions">
            <Link href="/produzione/configurazioni" prefetch={false} className="prod-btn secondary">
              Configurazioni
            </Link>
            <Link href="/produzione/consegne" prefetch={false} className="prod-btn secondary">
              Consegne
            </Link>
            <Link href="/produzione/distinta-base" prefetch={false} className="prod-btn secondary">
              Distinta base
            </Link>
            <Link href="/produzione/gelcoat" prefetch={false} className="prod-btn secondary">
              Gelcoat
            </Link>
            <Link href="/produzione/imballati" prefetch={false} className="prod-btn secondary">
              Imballati
            </Link>
            <Link href="/produzione/consegnati" prefetch={false} className="prod-btn secondary">
              Consegnati
            </Link>
            <button
              type="button"
              className="prod-btn primary"
              onClick={() => setShowNew((value) => !value)}
            >
              + Nuovo battello
            </button>
          </div>
        </div>

        <div className="prod-hero-stats">
          <div className="prod-hero-stat">
            <span className="prod-hero-stat-value">{activeBoats.length}</span>
            <span className="prod-hero-stat-label">Battelli in produzione</span>
          </div>
          <div className="prod-hero-stat-divider" />
          <div className={`prod-hero-stat ${heroStats.overdue > 0 ? "danger" : ""}`}>
            <span className="prod-hero-stat-value">{heroStats.overdue}</span>
            <span className="prod-hero-stat-label">Consegne in ritardo</span>
          </div>
          <div className="prod-hero-stat-divider" />
          <div className={`prod-hero-stat ${heroStats.soon > 0 ? "warn" : ""}`}>
            <span className="prod-hero-stat-value">{heroStats.soon}</span>
            <span className="prod-hero-stat-label">Consegne entro 7 giorni</span>
          </div>
        </div>
      </section>

      {(message || errorMessage) && (
        <div className={errorMessage ? "prod-message error" : "prod-message success"}>
          {errorMessage || message}
        </div>
      )}

      {showNew && (
        <section className="prod-new-card">
          <div className="prod-section-head">
            <div>
              <div className="prod-eyebrow">NUOVO ORDINE DI PRODUZIONE</div>
              <h2>Inserisci il battello</h2>
            </div>
          </div>

          {(modelOptions.length === 0 || colorOptions.length === 0) && (
            <div className="prod-config-warning">
              Prima di inserire il battello, aggiungi almeno un Modello e un Colore in
              <Link href="/produzione/configurazioni"> Configurazioni Produzione</Link>.
            </div>
          )}

          <div className="prod-form-grid">
            <Field label="Data di consegna richiesta">
              <input
                type="date"
                value={requestedDeliveryDate}
                onChange={(e) => setRequestedDeliveryDate(e.target.value)}
              />
            </Field>

            <Field label="Numero d'ordine *">
              <input
                value={orderNumber}
                onChange={(e) => setOrderNumber(e.target.value)}
                placeholder="Es. S2264"
              />
            </Field>

            <Field label="Modello battello *">
              <select
                value={modelBoat}
                onChange={(e) => setModelBoat(e.target.value)}
              >
                <option value="">Seleziona modello...</option>
                {modelOptions.map((option) => (
                  <option key={option.id} value={option.name}>
                    {option.name}
                  </option>
                ))}
              </select>
            </Field>

            {modelBoat && optionalBomSections.length > 0 && (
              <div className="prod-optional-sections">
                <div className="prod-optional-sections-label">
                  Optional di questo battello (dalla distinta base di {modelBoat})
                </div>
                {optionalBomSections.map((section) => (
                  <label key={section.id} className="prod-optional-section-row">
                    <input
                      type="checkbox"
                      checked={selectedOptionalSectionIds.has(section.id)}
                      onChange={() => toggleOptionalSection(section.id)}
                    />
                    {section.name}
                  </label>
                ))}
              </div>
            )}
            {modelBoat && !loadingOptionalSections && optionalBomSections.length === 0 && (
              <div className="prod-optional-sections-empty">
                Nessuna sezione optional in distinta base per {modelBoat} (solo dotazioni
                di serie, se presenti).
              </div>
            )}

            <Field label="Carena">
              <select
                value={hull}
                onChange={(e) => setHull(e.target.value)}
              >
                <option value="">Seleziona colore...</option>
                {colorOptions.map((option) => (
                  <option key={option.id} value={option.name}>
                    {option.name}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Ragno / Longheroni">
              <select
                value={stringers}
                onChange={(e) => setStringers(e.target.value)}
              >
                <option value="">Seleziona colore...</option>
                {colorOptions.map((option) => (
                  <option key={option.id} value={option.name}>
                    {option.name}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Coperta">
              <select
                value={deck}
                onChange={(e) => setDeck(e.target.value)}
              >
                <option value="">Seleziona colore...</option>
                {colorOptions.map((option) => (
                  <option key={option.id} value={option.name}>
                    {option.name}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Accessori">
              <input
                value={accessories}
                onChange={(e) => setAccessories(e.target.value)}
              />
            </Field>

            <Field label="Colore tubolare (opzionale)">
              <select
                value={tubeColor}
                onChange={(e) => setTubeColor(e.target.value)}
              >
                <option value="">Nessuno / non è un gommone...</option>
                {colorOptions.map((option) => (
                  <option key={option.id} value={option.name}>
                    {option.name}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Note" wide>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Es. Gruppo consolle Selva"
              />
            </Field>
          </div>

          <div className="prod-section-head" style={{ marginTop: 22 }}>
            <div>
              <div className="prod-eyebrow">TAPPEZZERIA (FACOLTATIVA)</div>
              <h2 style={{ fontSize: 17 }}>
                Cosa serve a questo battello
              </h2>
            </div>

            <button
              type="button"
              className="prod-btn secondary"
              onClick={addTappezzeriaRow}
              disabled={upholsterySuppliers.length === 0}
            >
              + Aggiungi tappezzeria
            </button>
          </div>

          {upholsterySuppliers.length === 0 && (
            <div className="prod-config-warning">
              Nessun fornitore con tappezzeria attiva (si attiva dalla
              scheda del fornitore).
            </div>
          )}

          {tappezzeriaRows.map((row) => (
            <div key={row.key} className="prod-form-grid" style={{ marginTop: 10 }}>
              <Field label="Fornitore">
                <select
                  value={row.supplierId}
                  onChange={(e) =>
                    updateTappezzeriaRow(row.key, {
                      supplierId: e.target.value,
                      itemId: "",
                      color: "",
                      detailsLogos: "",
                      stitching: "",
                      quilting: "",
                    })
                  }
                >
                  {upholsterySuppliers.map((supplier) => (
                    <option key={supplier.id} value={supplier.id}>
                      {supplier.name}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Articolo">
                <select
                  value={row.itemId}
                  onChange={(e) =>
                    updateTappezzeriaRow(row.key, {
                      itemId: e.target.value,
                    })
                  }
                >
                  <option value="">Seleziona articolo...</option>
                  {upholsteryItemsFor(row.supplierId).map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.description}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Colore">
                <select
                  value={row.color}
                  onChange={(e) =>
                    updateTappezzeriaRow(row.key, {
                      color: e.target.value,
                    })
                  }
                >
                  <option value="">Seleziona...</option>
                  {upholsteryOptionsFor(row.supplierId, "color").map(
                    (option) => (
                      <option key={option.id} value={option.name}>
                        {option.name}
                      </option>
                    )
                  )}
                </select>
              </Field>

              <Field label="Dettagli e loghi">
                <select
                  value={row.detailsLogos}
                  onChange={(e) =>
                    updateTappezzeriaRow(row.key, {
                      detailsLogos: e.target.value,
                    })
                  }
                >
                  <option value="">Seleziona...</option>
                  {upholsteryOptionsFor(
                    row.supplierId,
                    "details_logos"
                  ).map((option) => (
                    <option key={option.id} value={option.name}>
                      {option.name}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Cucitura">
                <select
                  value={row.stitching}
                  onChange={(e) =>
                    updateTappezzeriaRow(row.key, {
                      stitching: e.target.value,
                    })
                  }
                >
                  <option value="">Seleziona...</option>
                  {upholsteryOptionsFor(row.supplierId, "stitching").map(
                    (option) => (
                      <option key={option.id} value={option.name}>
                        {option.name}
                      </option>
                    )
                  )}
                </select>
              </Field>

              <Field label="Trapuntatura">
                <select
                  value={row.quilting}
                  onChange={(e) =>
                    updateTappezzeriaRow(row.key, {
                      quilting: e.target.value,
                    })
                  }
                >
                  <option value="">Seleziona...</option>
                  {upholsteryOptionsFor(row.supplierId, "quilting").map(
                    (option) => (
                      <option key={option.id} value={option.name}>
                        {option.name}
                      </option>
                    )
                  )}
                </select>
              </Field>

              <Field label="Nota">
                <input
                  value={row.note}
                  onChange={(e) =>
                    updateTappezzeriaRow(row.key, {
                      note: e.target.value,
                    })
                  }
                  placeholder="Facoltativa"
                />
              </Field>

              <Field label=" ">
                <button
                  type="button"
                  className="prod-btn secondary"
                  onClick={() => removeTappezzeriaRow(row.key)}
                >
                  Rimuovi
                </button>
              </Field>
            </div>
          ))}

          <div className="prod-section-head" style={{ marginTop: 22 }}>
            <div>
              <div className="prod-eyebrow">BIMINI (FACOLTATIVA)</div>
              <h2 style={{ fontSize: 17 }}>
                Bimini per questo battello
              </h2>
            </div>

            <button
              type="button"
              className="prod-btn secondary"
              onClick={addBiminiRow}
              disabled={biminiSuppliers.length === 0}
            >
              + Aggiungi Bimini
            </button>
          </div>

          {biminiSuppliers.length === 0 && (
            <div className="prod-config-warning">
              Nessun fornitore con Bimini attivo (si attiva dalla scheda
              del fornitore).
            </div>
          )}

          {biminiRows.map((row) => (
            <div key={row.key} className="prod-form-grid" style={{ marginTop: 10 }}>
              <Field label="Articolo">
                <select
                  value={row.itemId}
                  onChange={(e) =>
                    updateBiminiRow(row.key, {
                      itemId: e.target.value,
                    })
                  }
                >
                  <option value="">Seleziona articolo...</option>
                  {biminiItemsFor(biminiSupplierId).map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.description}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Colore">
                <select
                  value={row.color}
                  onChange={(e) =>
                    updateBiminiRow(row.key, {
                      color: e.target.value,
                    })
                  }
                >
                  <option value="">Seleziona...</option>
                  {biminiColorsFor(biminiSupplierId).map((option) => (
                    <option key={option.id} value={option.name}>
                      {option.name}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Nota">
                <input
                  value={row.note}
                  onChange={(e) =>
                    updateBiminiRow(row.key, {
                      note: e.target.value,
                    })
                  }
                  placeholder="Facoltativa"
                />
              </Field>

              <Field label=" ">
                <button
                  type="button"
                  className="prod-btn secondary"
                  onClick={() => removeBiminiRow(row.key)}
                >
                  Rimuovi
                </button>
              </Field>
            </div>
          ))}

          <div className="prod-section-head" style={{ marginTop: 22 }}>
            <div>
              <div className="prod-eyebrow">TELI (FACOLTATIVA)</div>
              <h2 style={{ fontSize: 17 }}>
                Teli per questo battello
              </h2>
            </div>

            <button
              type="button"
              className="prod-btn secondary"
              onClick={addTeliRow}
              disabled={teliSuppliers.length === 0}
            >
              + Aggiungi Telo
            </button>
          </div>

          {teliSuppliers.length === 0 && (
            <div className="prod-config-warning">
              Nessun fornitore con Teli attivo (si attiva dalla scheda
              del fornitore).
            </div>
          )}

          {teliRows.map((row) => (
            <div key={row.key} className="prod-form-grid" style={{ marginTop: 10 }}>
              <Field label="Tipo">
                <select
                  value={row.tipo}
                  onChange={(e) =>
                    updateTeliRow(row.key, {
                      tipo: e.target.value,
                    })
                  }
                >
                  {TELI_TIPI.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Articolo">
                <select
                  value={row.itemId}
                  onChange={(e) =>
                    updateTeliRow(row.key, {
                      itemId: e.target.value,
                    })
                  }
                >
                  <option value="">Seleziona articolo...</option>
                  {teliItemsFor(teliSupplierId).map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.description}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Colore">
                <select
                  value={row.color}
                  onChange={(e) =>
                    updateTeliRow(row.key, {
                      color: e.target.value,
                    })
                  }
                >
                  <option value="">Seleziona...</option>
                  {teliColorsFor(teliSupplierId).map((option) => (
                    <option key={option.id} value={option.name}>
                      {option.name}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Nota">
                <input
                  value={row.note}
                  onChange={(e) =>
                    updateTeliRow(row.key, {
                      note: e.target.value,
                    })
                  }
                  placeholder="Facoltativa"
                />
              </Field>

              <Field label=" ">
                <button
                  type="button"
                  className="prod-btn secondary"
                  onClick={() => removeTeliRow(row.key)}
                >
                  Rimuovi
                </button>
              </Field>
            </div>
          ))}

          <div className="prod-form-actions">
            <button
              type="button"
              className="prod-btn secondary"
              onClick={() => setShowNew(false)}
              disabled={saving}
            >
              Annulla
            </button>
            <button
              type="button"
              className="prod-btn primary"
              onClick={createBoat}
              disabled={
                saving ||
                modelOptions.length === 0 ||
                colorOptions.length === 0
              }
            >
              {saving ? "Salvataggio..." : "Inserisci in produzione"}
            </button>
          </div>
        </section>
      )}

      <section className="prod-main">
        <div className="prod-main-top">
          <div>
            <h2>Battelli in produzione</h2>
            <p>{activeBoats.length} battelli attivi, ordinati per consegna cliente.</p>
          </div>

          <div className="prod-print-actions">
            <Link href="/produzione/reparti" prefetch={false} className="prod-btn secondary">
              Reparti
            </Link>
            <button
              type="button"
              className="prod-btn secondary"
              onClick={downloadBoatsListPdf}
              disabled={boatsListPdfBusy || pdfLogoLoading || !pdfLogo}
            >
              {boatsListPdfBusy ? "Creazione PDF..." : "Stampa elenco battelli"}
            </button>
            <button
              type="button"
              className={`prod-btn secondary ${printPanel === "verniciatura" ? "active" : ""}`}
              onClick={() => openPrintPanel("verniciatura")}
            >
              Stampa programma verniciatura
            </button>
            <button
              type="button"
              className={`prod-btn secondary ${printPanel === "tubolari" ? "active" : ""}`}
              onClick={() => openPrintPanel("tubolari")}
            >
              Stampa programma tubolari
            </button>
            <button
              type="button"
              className="prod-btn primary"
              onClick={downloadUpholsteryStatusPdf}
              disabled={upholsteryPdfBusy || pdfLogoLoading || !pdfLogo}
            >
              {upholsteryPdfBusy ? "Creazione PDF..." : "Stato tappezzerie"}
            </button>
            <button
              type="button"
              className="prod-btn primary"
              onClick={downloadTeakStatusPdf}
              disabled={teakPdfBusy || pdfLogoLoading || !pdfLogo}
            >
              {teakPdfBusy ? "Creazione PDF..." : "Stato Teak"}
            </button>
            <button
              type="button"
              className="prod-btn primary"
              onClick={downloadBiminiStatusPdf}
              disabled={biminiPdfBusy || pdfLogoLoading || !pdfLogo}
            >
              {biminiPdfBusy ? "Creazione PDF..." : "Stato Bimini"}
            </button>
            <button
              type="button"
              className="prod-btn primary"
              onClick={downloadTeliStatusPdf}
              disabled={teliPdfBusy || pdfLogoLoading || !pdfLogo}
            >
              {teliPdfBusy ? "Creazione PDF..." : "Stato Teli"}
            </button>
            <button
              type="button"
              className="prod-btn primary"
              onClick={downloadMissingArticlesSummaryPdf}
              disabled={missingSummaryPdfBusy || pdfLogoLoading || !pdfLogo}
            >
              {missingSummaryPdfBusy
                ? "Creazione PDF..."
                : "Articoli mancanti (tutti i battelli)"}
            </button>
          </div>
        </div>

        {boatsListPdfError && (
          <div role="alert" className="prod-message error">
            {boatsListPdfError}
          </div>
        )}
        {upholsteryPdfError && (
          <div role="alert" className="prod-message error">
            {upholsteryPdfError}
          </div>
        )}
        {teakPdfError && (
          <div role="alert" className="prod-message error">
            {teakPdfError}
          </div>
        )}
        {biminiPdfError && (
          <div role="alert" className="prod-message error">
            {biminiPdfError}
          </div>
        )}
        {teliPdfError && (
          <div role="alert" className="prod-message error">
            {teliPdfError}
          </div>
        )}

        {missingSummaryPdfError && (
          <div role="alert" className="prod-message error">
            {missingSummaryPdfError}
          </div>
        )}
        {!pdfLogoLoading && !pdfLogo && (
          <p role="status" className="prod-pdf-logo-missing">
            Nessun logo configurato —{" "}
            <Link href="/produzione/configurazioni">
              caricalo una volta in Configurazioni
            </Link>
            .
          </p>
        )}

        {printPanel && (
          <div className="prod-print-panel">
            <strong>
              Programma{" "}
              {printPanel === "tubolari"
                ? "Tubolari"
                : verniciaturaDept?.name || "Verniciatura"}
            </strong>
            <p>
              Spunta i battelli da mettere nel PDF (in qualsiasi combinazione,
              non serve che siano di fila).
              {printPanel === "tubolari" &&
                !tubolariShowAll &&
                (() => {
                  const printedCount = activeBoats.filter(
                    (boat) => tubolariPrinted[boat.id]
                  ).length;
                  return printedCount > 0 ? (
                    <>
                      {" "}
                      {printedCount} gia' stampat{printedCount === 1 ? "o" : "i"} non
                      compaiono piu' qui.
                    </>
                  ) : null;
                })()}
            </p>

            {printPanel === "tubolari" && (
              <label className="prod-print-showall">
                <input
                  type="checkbox"
                  checked={tubolariShowAll}
                  onChange={(e) => setTubolariShowAll(e.target.checked)}
                />
                Mostra tutti i battelli in produzione (anche quelli già stampati)
              </label>
            )}

            {printCandidateRows.length === 0 ? (
              <p className="prod-print-empty">
                {(() => {
                  const dept = printPanel === "tubolari" ? tubolariDept : verniciaturaDept;
                  if (!dept) {
                    return printPanel === "tubolari"
                      ? 'Reparto "Tubolari" non trovato tra i reparti configurati.'
                      : 'Reparto "Verniciatura" non trovato tra i reparti configurati.';
                  }
                  if (activeBoats.length === 0) {
                    return "Nessun battello attivo in produzione.";
                  }
                  // Verniciatura mostra sempre tutti i battelli attivi senza
                  // esclusioni, quindi puo' arrivare a zero solo se non ce
                  // ne sono. Tubolari invece esclude i gia' stampati, a
                  // meno che non sia spuntato "mostra tutti".
                  if (printPanel === "tubolari" && tubolariShowAll) {
                    return "Nessun battello attivo in produzione.";
                  }
                  return "Tutti i battelli sono gia' stati stampati.";
                })()}
              </p>
            ) : (
              <div className="prod-print-boatlist">
                {printCandidateRows.map((row) => (
                  <label key={row.boat.id} className="prod-print-boat-row">
                    <input
                      type="checkbox"
                      checked={Boolean(printSelected[row.boat.id])}
                      onChange={(e) =>
                        setPrintSelected((current) => ({
                          ...current,
                          [row.boat.id]: e.target.checked,
                        }))
                      }
                    />
                    <span className="prod-print-boat-prog">
                      {row.boat.progressive_no ?? "—"}
                    </span>
                    <span className="prod-print-boat-order">{row.boat.order_number}</span>
                    <span className="prod-print-boat-model">{row.boat.model_boat}</span>
                  </label>
                ))}
              </div>
            )}

            <div className="prod-print-panel-controls">
              <span className="prod-print-count">
                {printCandidateRows.filter((row) => printSelected[row.boat.id]).length} di{" "}
                {printCandidateRows.length} selezionati
              </span>
              <button
                type="button"
                className="prod-btn secondary"
                onClick={() =>
                  setPrintSelected(
                    Object.fromEntries(printCandidateRows.map((row) => [row.boat.id, true]))
                  )
                }
              >
                Seleziona tutti
              </button>
              <button
                type="button"
                className="prod-btn secondary"
                onClick={() =>
                  setPrintSelected(
                    Object.fromEntries(printCandidateRows.map((row) => [row.boat.id, false]))
                  )
                }
              >
                Deseleziona tutti
              </button>
              <button
                type="button"
                className="prod-btn secondary"
                onClick={() => setPrintPanel(null)}
                disabled={printBusy}
              >
                Annulla
              </button>
              <button
                type="button"
                className="prod-btn primary"
                onClick={generateDeptPdf}
                disabled={printBusy}
              >
                {printBusy ? "Creazione PDF..." : "Genera PDF"}
              </button>
            </div>
            {printError && (
              <div role="alert" className="prod-message error">
                {printError}
              </div>
            )}
          </div>
        )}

        <div className="prod-table-wrap">
          <table className="prod-table">
            <thead>
              <tr>
                <th>Prog.</th>
                <th>N° ordine</th>
                <th>Battello</th>
                <th>Matricola</th>
                <th>Consegna richiesta</th>
                <th>Tappezzeria</th>
                <th>Note</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {activeBoats.length === 0 ? (
                <tr>
                  <td colSpan={8} className="prod-empty-cell">
                    Nessun battello attualmente in produzione.
                  </td>
                </tr>
              ) : (
                activeBoats.map((boat) => {
                  const urgency = deliveryUrgency(boat.requested_delivery_date);

                  return (
                    <tr
                      key={boat.id}
                      onClick={() => router.push(`/produzione/${boat.id}`)}
                      className="prod-click-row"
                    >
                      <td className="prod-prog-cell" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="number"
                          min="1"
                          className="prod-prog-input"
                          placeholder="—"
                          value={boat.progressive_no ?? ""}
                          onChange={(e) => editProgressiveDraft(boat.id, e.target.value)}
                          onBlur={(e) => saveProgressive(boat.id, e.target.value)}
                        />
                      </td>
                      <td><span className="prod-order">{boat.order_number}</span></td>
                      <td>
                        <div className="prod-boat-cell">
                          <span className="prod-boat-model">{boat.model_boat}</span>
                          <span className="prod-boat-meta">
                            Carena {boat.hull || "—"} · Ragno/Longh. {boat.stringers || "—"} · Coperta {boat.deck || "—"}
                          </span>
                        </div>
                      </td>
                      <td className="prod-prog-cell" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="text"
                          className="prod-matricola-input"
                          placeholder="—"
                          value={boat.matricola ?? ""}
                          onChange={(e) => editMatricolaDraft(boat.id, e.target.value)}
                          onBlur={(e) => saveMatricola(boat.id, e.target.value)}
                        />
                      </td>
                      <td
                        className={`prod-date-cell ${urgency === "overdue" ? "overdue" : urgency === "soon" ? "soon" : ""}`}
                      >
                        {boat.requested_delivery_date
                          ? formatItDate(boat.requested_delivery_date)
                          : "—"}
                      </td>
                      <td>
                        {upholsteryBoatIds.has(boat.id) ? (
                          <span className="prod-tap-pill yes">Inserita</span>
                        ) : (
                          <span className="prod-tap-pill no">Da inserire</span>
                        )}
                      </td>
                      <td className="prod-note-cell">{boat.note || "—"}</td>
                      <td className="prod-actions-cell" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          className="prod-pack-btn"
                          onClick={() =>
                            packBoat(
                              boat.id,
                              `${boat.order_number} · ${boat.model_boat}`
                            )
                          }
                        >
                          Imballa battello
                        </button>
                        <button
                          type="button"
                          className="prod-qc-btn"
                          title="Controllo qualita' e guida foto"
                          disabled={pdfLogoLoading || !pdfLogo || qcPdfBusyId === boat.id}
                          onClick={() => downloadQualityControlPdf(boat)}
                        >
                          <ChecklistIcon />
                        </button>
                        <button
                          type="button"
                          className="prod-photo-btn"
                          title="Archivio foto battello"
                          onClick={() =>
                            setGalleryBoat({
                              id: boat.id,
                              label: `${boat.order_number} · ${boat.model_boat}`,
                            })
                          }
                        >
                          <CameraIcon />
                          {Boolean(photoCountByBoatId[boat.id]) && (
                            <span className="prod-photo-badge">
                              {photoCountByBoatId[boat.id]}
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          className="prod-doc-btn"
                          title="Documenti PDF battello"
                          onClick={() =>
                            setDocsBoat({
                              id: boat.id,
                              label: `${boat.order_number} · ${boat.model_boat}`,
                            })
                          }
                        >
                          <DocumentIcon />
                          {Boolean(docCountByBoatId[boat.id]) && (
                            <span className="prod-photo-badge">
                              {docCountByBoatId[boat.id]}
                            </span>
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {galleryBoat && (
        <BoatPhotosModal
          boatId={galleryBoat.id}
          boatLabel={galleryBoat.label}
          onClose={() => setGalleryBoat(null)}
          onCountChange={(boatId, count) =>
            setPhotoCountByBoatId((current) => ({ ...current, [boatId]: count }))
          }
        />
      )}

      {docsBoat && (
        <BoatDocumentsModal
          boatId={docsBoat.id}
          boatLabel={docsBoat.label}
          onClose={() => setDocsBoat(null)}
          onCountChange={(boatId, count) =>
            setDocCountByBoatId((current) => ({ ...current, [boatId]: count }))
          }
        />
      )}

      <Styles />
    </div>
  );
}

function Field({
  label,
  children,
  wide = false,
}: {
  label: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <label className={`prod-field ${wide ? "wide" : ""}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}

function todayInputValue() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatItDate(value: string) {
  if (!value) return "";
  const [year, month, day] = value.split("-");
  if (!year || !month || !day) return value;
  return `${day}/${month}/${year}`;
}

function Styles() {
  return (
    <style jsx global>{`
      .prod-pdf-logo-missing { margin: 8px 0 0; font-size: 11px; color: #c08a3e; }
      .prod-pdf-logo-missing a { color: #8f6636; font-weight: 800; }

      .prod-main {
        position: relative;
        margin-top: 18px;
        min-width: 0;
        padding: 28px;
        border: 1px solid rgba(19,34,39,.10);
        border-radius: 20px;
        background: #ffffff;
        box-shadow: 0 18px 40px -30px rgba(16,32,42,.28);
      }

      .prod-main-top {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 16px;
        margin-bottom: 18px;
        padding-bottom: 18px;
        border-bottom: 1px solid rgba(19,34,39,.08);
      }

      .prod-main-top h2 {
        margin: 0;
        font-family: var(--font-serif), serif;
        font-size: 21px;
        font-weight: 600;
        letter-spacing: -.2px;
      }

      .prod-main-top p {
        margin: 5px 0 0;
        color: rgba(22,38,43,.55);
        font-size: 11px;
      }

      .prod-print-actions {
        display: flex;
        flex-wrap: wrap;
        justify-content: flex-end;
        gap: 8px;
      }

      .prod-btn.secondary.active {
        border-color: rgba(199,154,93,.55);
        background: rgba(199,154,93,.14);
        color: #8f6636;
      }

      .prod-print-panel {
        margin-top: 16px;
        padding: 15px 16px;
        border: 1px solid rgba(199,154,93,.24);
        border-radius: 12px;
        background: rgba(199,154,93,.06);
      }

      .prod-print-panel strong {
        display: block;
        font-size: 11px;
        font-weight: 800;
        letter-spacing: .3px;
      }

      .prod-print-panel p {
        margin: 6px 0 0;
        color: rgba(22,38,43,.6);
        font-size: 10.5px;
        line-height: 1.5;
        max-width: 640px;
      }

      .prod-print-panel-controls {
        margin-top: 12px;
        display: flex;
        flex-wrap: wrap;
        align-items: flex-end;
        gap: 10px;
      }

      .prod-print-count {
        margin-right: 4px;
        padding: 8px 12px;
        border: 1px solid rgba(19,34,39,.14);
        border-radius: 8px;
        background: rgba(199,154,93,.08);
        color: #16262b;
        font-size: 11px;
        font-weight: 700;
        white-space: nowrap;
      }

      .prod-print-empty {
        margin: 12px 0 0;
        color: rgba(22,38,43,.55);
        font-size: 11px;
      }

      .prod-print-boatlist {
        margin-top: 12px;
        max-height: 240px;
        overflow-y: auto;
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
        gap: 4px;
        padding: 10px;
        border: 1px solid rgba(19,34,39,.12);
        border-radius: 10px;
        background: #fbf8f2;
      }

      .prod-print-showall {
        display: flex;
        align-items: center;
        gap: 7px;
        font-size: 12px;
        margin: 4px 0 10px;
        cursor: pointer;
      }

      .prod-print-boat-row {
        display: flex;
        align-items: center;
        gap: 7px;
        padding: 6px 8px;
        border-radius: 7px;
        cursor: pointer;
        font-size: 11px;
      }

      .prod-print-boat-row:hover {
        background: rgba(199,154,93,.10);
      }

      .prod-print-boat-row input[type="checkbox"] {
        width: 14px;
        height: 14px;
        flex-shrink: 0;
        cursor: pointer;
        accent-color: #c79a5d;
      }

      .prod-print-boat-prog {
        flex-shrink: 0;
        min-width: 24px;
        font-family: var(--font-serif), serif;
        color: #8f6636;
        font-weight: 700;
      }

      .prod-print-boat-order {
        flex-shrink: 0;
        color: #16262b;
        font-weight: 700;
      }

      .prod-print-boat-model {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: rgba(22,38,43,.6);
      }

      .prod-prog-cell {
        padding: 6px 8px !important;
      }

      .prod-prog-input {
        width: 58px;
        min-height: 32px;
        padding: 0 7px;
        background: #fbf8f2;
        color: #8f6636;
        border: 1px solid rgba(19,34,39,.14);
        border-radius: 7px;
        font-family: var(--font-serif), serif;
        font-variant-numeric: tabular-nums;
        font-size: 12px;
        font-weight: 700;
        text-align: center;
      }

      .prod-prog-input:focus {
        outline: none;
        border-color: rgba(199,154,93,.6);
      }

      .prod-page {
        width: 100%;
        max-width: 1500px;
        margin: 0 auto;
        color: #16262b;
      }

      .prod-loading {
        min-height: 55vh;
        display: grid;
        place-items: center;
        color: rgba(22,38,43,.6);
        font-weight: 700;
      }

      .prod-hero {
        position: relative;
        overflow: hidden;
        padding: 32px 34px 28px;
        display: flex;
        flex-direction: column;
        gap: 20px;
        color: #f5efe2;
        border: 1px solid rgba(199,154,93,.28);
        border-radius: 22px;
        background:
          radial-gradient(circle at 88% -10%, rgba(199,154,93,.18), transparent 42%),
          linear-gradient(150deg,#10202a,#16303a 78%);
        box-shadow: 0 34px 68px -38px rgba(16,32,42,.55);
      }

      .prod-hero::before {
        content: "";
        position: absolute;
        top: 0;
        left: 0;
        right: 0;
        height: 3px;
        background: linear-gradient(90deg, #c79a5d, #8f6636 55%, transparent);
        opacity: .85;
      }

      .prod-hero-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 20px;
      }

      .prod-eyebrow {
        color: #c79a5d;
        font-size: 9px;
        font-weight: 800;
        letter-spacing: 2.2px;
        text-transform: uppercase;
      }

      .prod-hero h1 {
        margin: 7px 0 0;
        color: #f5efe2;
        font-family: var(--font-serif), serif;
        font-size: 34px;
        line-height: 1.05;
        font-weight: 600;
        letter-spacing: -.4px;
      }

      .prod-hero p,
      .prod-section-head p {
        max-width: 760px;
        margin: 9px 0 0;
        font-size: 11px;
        line-height: 1.55;
      }

      .prod-hero p {
        color: rgba(245,239,226,.68);
      }

      .prod-section-head p {
        color: rgba(22,38,43,.6);
      }

      .prod-hero-stats {
        display: flex;
        align-items: stretch;
        gap: 22px;
        padding-top: 18px;
        border-top: 1px solid rgba(245,239,226,.14);
      }

      .prod-hero-stat {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }

      .prod-hero-stat-value {
        font-family: var(--font-serif), serif;
        font-variant-numeric: tabular-nums;
        font-size: 30px;
        font-weight: 700;
        line-height: 1;
        color: #f5efe2;
      }

      .prod-hero-stat.danger .prod-hero-stat-value {
        color: #e08a78;
      }

      .prod-hero-stat.warn .prod-hero-stat-value {
        color: #e4bc7c;
      }

      .prod-hero-stat-label {
        color: rgba(245,239,226,.6);
        font-size: 9px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: .7px;
      }

      .prod-hero-stat-divider {
        width: 1px;
        background: rgba(245,239,226,.16);
      }

      .prod-actions,
      .prod-form-actions {
        display: flex;
        flex-wrap: wrap;
        justify-content: flex-end;
        gap: 8px;
      }

      .prod-btn {
        min-height: 39px;
        padding: 0 13px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border-radius: 9px;
        cursor: pointer;
        text-decoration: none;
        font-size: 10px;
        font-weight: 800;
      }

      .prod-btn.primary {
        border: 1px solid #132227;
        background: #132227;
        color: #f5efe2;
      }

      .prod-btn.secondary {
        border: 1px solid rgba(19,34,39,.16);
        background: #ffffff;
        color: #16262b;
      }

      .prod-btn:disabled {
        opacity: .5;
        cursor: wait;
      }

      .prod-message {
        margin-top: 12px;
        padding: 11px 13px;
        border-radius: 9px;
        font-size: 11px;
        font-weight: 700;
      }

      .prod-message.success {
        border: 1px solid rgba(62,122,94,.28);
        background: rgba(62,122,94,.08);
        color: #3e7a5e;
      }

      .prod-message.error {
        border: 1px solid rgba(173,76,60,.28);
        background: rgba(173,76,60,.08);
        color: #ad4c3c;
      }

      .prod-new-card,
      .prod-section {
        margin-top: 12px;
        padding: 17px;
        border: 1px solid rgba(19,34,39,.10);
        border-radius: 14px;
        background: #ffffff;
      }

      .prod-section-head.horizontal {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px;
      }

      .prod-section-head h2 {
        margin: 5px 0 0;
        font-family: var(--font-serif), serif;
        font-size: 18px;
        font-weight: 600;
      }

      .prod-count {
        min-width: 30px;
        min-height: 30px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border: 1px solid rgba(199,154,93,.30);
        border-radius: 999px;
        background: rgba(199,154,93,.08);
        color: #8f6636;
        font-size: 10px;
        font-weight: 800;
      }

      .prod-config-warning {
        margin-top: 13px;
        padding: 10px 12px;
        border: 1px solid rgba(192,138,62,.30);
        border-radius: 8px;
        background: rgba(192,138,62,.08);
        color: #96682c;
        font-size: 9px;
        font-weight: 700;
      }

      .prod-config-warning a {
        color: #8f6636;
        font-weight: 800;
        text-decoration: underline;
      }

      .prod-form-grid {
        margin-top: 15px;
        display: grid;
        grid-template-columns: repeat(4,minmax(0,1fr));
        gap: 10px;
      }

      .prod-field {
        min-width: 0;
      }

      .prod-field.wide {
        grid-column: span 2;
      }

      .prod-optional-sections {
        grid-column: 1 / -1;
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding: 10px 12px;
        border: 1px solid rgba(19,34,39,.12);
        border-radius: 9px;
        background: #fbf8f2;
      }
      .prod-optional-sections-label {
        font-size: 10px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: .5px;
        opacity: .6;
        margin-bottom: 2px;
      }
      .prod-optional-section-row {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 12.5px;
        cursor: pointer;
      }
      .prod-optional-sections-empty {
        grid-column: 1 / -1;
        font-size: 11.5px;
        opacity: .5;
        padding: 2px 2px 4px;
      }

      .prod-field > span {
        margin-bottom: 5px;
        display: block;
        color: rgba(22,38,43,.55);
        font-size: 8px;
        font-weight: 800;
        text-transform: uppercase;
        letter-spacing: .6px;
      }

      .prod-field input,
      .prod-field textarea,
      .prod-field select {
        width: 100%;
        min-height: 39px;
        box-sizing: border-box;
        padding: 0 10px;
        border: 1px solid rgba(19,34,39,.14);
        border-radius: 8px;
        outline: none;
        background: #fbf8f2;
        color: #16262b;
        font-size: 11px;
      }

      .prod-field textarea {
        min-height: 70px;
        padding: 10px;
        resize: vertical;
      }

      .prod-field input:focus,
      .prod-field textarea:focus,
      .prod-field select:focus {
        border-color: rgba(199,154,93,.6);
      }

      .prod-form-actions {
        margin-top: 13px;
      }

      .prod-table-wrap {
        margin-top: 13px;
        overflow-x: auto;
        border: 1px solid rgba(19,34,39,.10);
        border-radius: 10px;
      }

      .prod-table {
        width: 100%;
        min-width: 900px;
        border-collapse: collapse;
        font-size: 10px;
      }

      .prod-table th {
        padding: 12px 10px;
        background: #fbf8f2;
        color: rgba(22,38,43,.55);
        text-align: left;
        font-size: 8px;
        font-weight: 800;
        letter-spacing: .8px;
        text-transform: uppercase;
        white-space: nowrap;
        border-bottom: 1px solid rgba(19,34,39,.10);
      }

      .prod-table td {
        padding: 13px 10px;
        border-top: 1px solid rgba(19,34,39,.07);
        vertical-align: middle;
      }

      .prod-click-row {
        cursor: pointer;
        transition: background-color .12s ease, box-shadow .12s ease;
      }

      .prod-click-row:hover {
        background: rgba(199,154,93,.06);
        box-shadow: inset 3px 0 0 #c79a5d;
      }

      .prod-order {
        color: #8f6636;
        font-family: var(--font-serif), serif;
        font-weight: 600;
        letter-spacing: .1px;
      }

      .prod-boat-cell {
        display: flex;
        flex-direction: column;
        gap: 3px;
      }

      .prod-boat-model {
        font-size: 12px;
        font-weight: 700;
        color: #16262b;
      }

      .prod-boat-meta {
        font-size: 9.5px;
        color: rgba(22,38,43,.5);
        letter-spacing: .1px;
      }

      .prod-date-cell {
        font-variant-numeric: tabular-nums;
        color: #16262b;
        font-weight: 700;
        white-space: nowrap;
      }

      .prod-date-cell.overdue {
        color: #ad4c3c;
      }

      .prod-date-cell.soon {
        color: #c08a3e;
      }

      .prod-tap-pill {
        display: inline-flex;
        align-items: center;
        padding: 4px 9px;
        border-radius: 999px;
        font-size: 9px;
        font-weight: 700;
        white-space: nowrap;
      }

      .prod-tap-pill.yes {
        border: 1px solid rgba(62,122,94,.30);
        background: rgba(62,122,94,.08);
        color: #3e7a5e;
      }

      .prod-tap-pill.no {
        border: 1px solid rgba(19,34,39,.14);
        background: #fbf8f2;
        color: rgba(22,38,43,.5);
      }

      .prod-note-cell {
        max-width: 260px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: rgba(22,38,43,.55);
      }

      .prod-matricola-input {
        width: 110px;
        min-height: 32px;
        padding: 0 8px;
        background: #fbf8f2;
        color: #16262b;
        border: 1px solid rgba(19,34,39,.14);
        border-radius: 7px;
        font-size: 11px;
        font-weight: 600;
      }

      .prod-matricola-input:focus {
        outline: none;
        border-color: rgba(199,154,93,.6);
      }

      .prod-deliver-btn {
        min-height: 32px;
        padding: 0 11px;
        border: 1px solid rgba(62,122,94,.32);
        border-radius: 7px;
        background: rgba(62,122,94,.1);
        color: #3e7a5e;
        cursor: pointer;
        font-size: 9px;
        font-weight: 800;
        white-space: nowrap;
      }

      .prod-deliver-btn:hover {
        background: rgba(62,122,94,.18);
      }

      .prod-pack-btn {
        min-height: 32px;
        padding: 0 11px;
        border: 1px solid rgba(180,120,20,.32);
        border-radius: 7px;
        background: rgba(180,120,20,.1);
        color: #b47814;
        cursor: pointer;
        font-size: 9px;
        font-weight: 800;
        white-space: nowrap;
      }

      .prod-pack-btn:hover {
        background: rgba(180,120,20,.18);
      }

      .prod-actions-cell {
        display: flex;
        align-items: center;
        gap: 6px;
      }

      .prod-qc-btn {
        position: relative;
        min-width: 32px;
        min-height: 32px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border: 1px solid rgba(37,99,163,.22);
        border-radius: 7px;
        background: rgba(37,99,163,.08);
        color: #2563a3;
        cursor: pointer;
      }

      .prod-qc-btn:hover {
        background: rgba(37,99,163,.16);
        border-color: rgba(37,99,163,.4);
        color: #2563a3;
      }

      .prod-qc-btn:disabled {
        opacity: 0.5;
        cursor: default;
      }

      .prod-photo-btn {
        position: relative;
        min-width: 32px;
        min-height: 32px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border: 1px solid rgba(19,34,39,.14);
        border-radius: 7px;
        background: #fbf8f2;
        color: #8f6636;
        cursor: pointer;
      }

      .prod-photo-btn:hover {
        background: rgba(199,154,93,.14);
        border-color: rgba(199,154,93,.4);
        color: #8f6636;
      }

      .prod-photo-badge {
        position: absolute;
        top: -6px;
        right: -6px;
        min-width: 15px;
        height: 15px;
        padding: 0 3px;
        border-radius: 999px;
        background: #8f6636;
        color: #f5efe2;
        font-size: 8.5px;
        font-weight: 800;
        display: flex;
        align-items: center;
        justify-content: center;
        line-height: 1;
      }

      .prod-doc-btn {
        position: relative;
        min-width: 32px;
        min-height: 32px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border: 1px solid rgba(90,74,160,.22);
        border-radius: 7px;
        background: rgba(90,74,160,.08);
        color: #6c56b8;
        cursor: pointer;
      }

      .prod-doc-btn:hover {
        background: rgba(90,74,160,.16);
        border-color: rgba(90,74,160,.4);
        color: #6c56b8;
      }

      .prod-empty,
      .prod-empty-cell {
        padding: 30px;
        color: rgba(22,38,43,.45);
        text-align: center;
        font-size: 10px;
      }

      @media (max-width: 1000px) {
        .prod-form-grid {
          grid-template-columns: repeat(2,minmax(0,1fr));
        }
      }

      @media (max-width: 700px) {
        .prod-hero-top {
          align-items: stretch;
          flex-direction: column;
        }

        .prod-hero-stats {
          flex-wrap: wrap;
          row-gap: 14px;
        }

        .prod-actions,
        .prod-form-actions {
          justify-content: flex-start;
        }

        .prod-form-grid {
          grid-template-columns: 1fr;
        }

        .prod-field.wide {
          grid-column: span 1;
        }

        .prod-main-top {
          flex-direction: column;
          align-items: stretch;
        }

        .prod-print-actions {
          justify-content: flex-start;
        }
      }
    `}</style>
  );
}
