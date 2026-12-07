"use client";

import React, { use, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import jsPDF from "jspdf";
import { supabase } from "../../../lib/supabaseClient";
import { fetchCompanyLogo, drawCompanyLogoTopRight } from "../../../lib/pdfLogo";
import { computePlafondStatus, PlafondStatus } from "../../../lib/plafond";
import {
  loadSupplierInvoiceData,
  createInvoice,
  deleteInvoiceById,
  loadOrderItemsReference,
  loadSupplierOrderOptions,
  Invoice,
  OrderItemReference,
  SupplierOrderOption,
} from "../../../lib/invoices";
import {
  loadSupplierShipmentData,
  createShipment,
  uploadShipmentPdf,
  deleteShipmentById,
  Shipment,
} from "../../../lib/shipments";

type Item = {
  id: string;
  code: string;
  supplier_code: string | null;
  description: string;
  unit: string | null;
  stock: number;
  min_stock: number;
  price: number;
  on_order: number;
  image_url: string | null;
  category: string;
};

type WarehouseSort =
  | "supplier_code"
  | "description"
  | "stock";

type UserPermissions = {
  view_prices?: boolean;
  view_inventory_value?: boolean;
  [key: string]: boolean | undefined;
};

type IntentDeclaration = {
  id: string;
  declaration_number: string;
  valid_from: string;
  valid_to: string | null;
  plafond_amount: number;
  note: string | null;
};

type IntentDeclarationRow = {
  id: string;
  declaration_number: string | null;
  valid_from: string;
  valid_to: string | null;
  plafond_amount: number | string;
  note: string | null;
};

type DeclarationDraft = {
  declaration_number: string;
  valid_from: string;
  valid_to: string;
  plafond_amount: string;
  note: string;
};

const EMPTY_DECLARATION_DRAFT: DeclarationDraft = {
  declaration_number: "",
  valid_from: "",
  valid_to: "",
  plafond_amount: "",
  note: "",
};

type InvoiceDraft = {
  invoice_number: string;
  invoice_date: string;
  archive_code: string;
  amount: string;
  note: string;
};

const EMPTY_INVOICE_DRAFT: InvoiceDraft = {
  invoice_number: "",
  invoice_date: "",
  archive_code: "",
  amount: "",
  note: "",
};

type ShipmentDraft = {
  ddt_number: string;
  ddt_date: string;
  archive_code: string;
  note: string;
};

const EMPTY_SHIPMENT_DRAFT: ShipmentDraft = {
  ddt_number: "",
  ddt_date: "",
  archive_code: "",
  note: "",
};

type UpholsteryOptionType =
  | "color"
  | "details_logos"
  | "stitching"
  | "quilting";

type UpholsteryOption = {
  id: string;
  option_type: UpholsteryOptionType;
  name: string;
};

type UpholsteryOptionGroups = {
  color: UpholsteryOption[];
  details_logos: UpholsteryOption[];
  stitching: UpholsteryOption[];
  quilting: UpholsteryOption[];
};

type KitDraft = {
  matricola: string;
  scannerCode: string;
  unitPrice: string;
  color: string;
  detailsLogos: string;
  stitching: string;
  quilting: string;
  note: string;
  boatUpholsteryId: string;
};

type OpenBoatRequest = {
  id: string;
  itemId: string;
  boatOrderNumber: string;
  boatModel: string;
  color: string;
};

const EMPTY_UPHOLSTERY_GROUPS: UpholsteryOptionGroups = {
  color: [],
  details_logos: [],
  stitching: [],
  quilting: [],
};

const EMPTY_KIT_DRAFT: KitDraft = {
  matricola: "",
  scannerCode: "",
  unitPrice: "",
  color: "",
  detailsLogos: "",
  stitching: "",
  quilting: "",
  note: "",
  boatUpholsteryId: "",
};

type BiminiKitDraft = {
  matricola: string;
  scannerCode: string;
  unitPrice: string;
  color: string;
  note: string;
  boatBiminiId: string;
};

const EMPTY_BIMINI_KIT_DRAFT: BiminiKitDraft = {
  matricola: "",
  scannerCode: "",
  unitPrice: "",
  color: "",
  note: "",
  boatBiminiId: "",
};

const TELI_TIPI = [
  "Copriconsolle",
  "Copriseduta",
  "Copribattello",
] as const;

type OpenBoatTeliRequest = {
  id: string;
  itemId: string;
  tipo: string;
  boatOrderNumber: string;
  boatModel: string;
  color: string;
};

type TeliKitDraft = {
  tipo: string;
  matricola: string;
  scannerCode: string;
  unitPrice: string;
  color: string;
  note: string;
  boatTeliId: string;
};

const EMPTY_TELI_KIT_DRAFT: TeliKitDraft = {
  tipo: TELI_TIPI[0],
  matricola: "",
  scannerCode: "",
  unitPrice: "",
  color: "",
  note: "",
  boatTeliId: "",
};

export default function SupplierDetail({
  params,
}: {
  params: Promise<{ supplierId: string }> | { supplierId: string };
}) {
  const resolvedParams =
    typeof (params as any)?.then === "function"
      ? use(params as Promise<{ supplierId: string }>)
      : (params as { supplierId: string });

  const supplierId = resolvedParams.supplierId;

  const [supplierName, setSupplierName] = useState("Fornitore");
  const [upholsteryEnabled, setUpholsteryEnabled] =
    useState(false);
  const [windshieldEnabled, setWindshieldEnabled] =
    useState(false);
  const [teakEnabled, setTeakEnabled] =
    useState(false);
  const [biminiEnabled, setBiminiEnabled] =
    useState(false);
  const [teliEnabled, setTeliEnabled] =
    useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [onlyLowStock, setOnlyLowStock] = useState(false);

  const [warehouseSort, setWarehouseSort] =
    useState<WarehouseSort>("supplier_code");

  const [canViewPrices, setCanViewPrices] =
    useState(false);

  const [
    canViewInventoryValue,
    setCanViewInventoryValue,
  ] = useState(false);

  const [permissionsReady, setPermissionsReady] =
    useState(false);

  const [upholsteryOptions, setUpholsteryOptions] =
    useState<UpholsteryOptionGroups>(EMPTY_UPHOLSTERY_GROUPS);

  const [openKitItemId, setOpenKitItemId] = useState("");
  const [kitDraft, setKitDraft] = useState<KitDraft>(EMPTY_KIT_DRAFT);
  const [kitSaving, setKitSaving] = useState(false);
  const [kitMessage, setKitMessage] = useState("");
  const [kitError, setKitError] = useState("");

  const [openBoatRequests, setOpenBoatRequests] = useState<
    OpenBoatRequest[]
  >([]);

  const [itemCategoryTab, setItemCategoryTab] =
    useState<"tappezzeria" | "bimini" | "teli" | "altri">("tappezzeria");

  const [biminiOptions, setBiminiOptions] = useState<
    { id: string; name: string }[]
  >([]);

  const [biminiKitDraft, setBiminiKitDraft] = useState<BiminiKitDraft>(
    EMPTY_BIMINI_KIT_DRAFT
  );

  const [openBoatBiminiRequests, setOpenBoatBiminiRequests] = useState<
    OpenBoatRequest[]
  >([]);

  const [teliOptions, setTeliOptions] = useState<
    { id: string; name: string }[]
  >([]);

  const [teliKitDraft, setTeliKitDraft] = useState<TeliKitDraft>(
    EMPTY_TELI_KIT_DRAFT
  );

  const [openBoatTeliRequests, setOpenBoatTeliRequests] = useState<
    OpenBoatTeliRequest[]
  >([]);

  const [companyLogo, setCompanyLogo] = useState("");

  const [leadTimeStats, setLeadTimeStats] =
    useState<{ avgDays: number; count: number } | null>(null);

  const [intentDeclarationEnabled, setIntentDeclarationEnabled] =
    useState(false);
  const [intentDeclarations, setIntentDeclarations] = useState<
    IntentDeclaration[]
  >([]);
  const [plafondStatus, setPlafondStatus] = useState<PlafondStatus | null>(
    null
  );
  const [plafondLoading, setPlafondLoading] = useState(false);
  const [showAddDeclaration, setShowAddDeclaration] = useState(false);
  const [declarationDraft, setDeclarationDraft] = useState<DeclarationDraft>(
    EMPTY_DECLARATION_DRAFT
  );
  const [declarationSaving, setDeclarationSaving] = useState(false);
  const [declarationMessage, setDeclarationMessage] = useState("");

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [invoicesLoading, setInvoicesLoading] = useState(false);
  const [showAddInvoice, setShowAddInvoice] = useState(false);
  const [invoiceDraft, setInvoiceDraft] = useState<InvoiceDraft>(
    EMPTY_INVOICE_DRAFT
  );
  const [invoiceItemQty, setInvoiceItemQty] = useState<
    Record<string, string>
  >({});
  const [invoiceSaving, setInvoiceSaving] = useState(false);
  const [invoiceMessage, setInvoiceMessage] = useState("");

  const [addedOrderIds, setAddedOrderIds] = useState<string[]>([]);
  const [supplierOrderOptions, setSupplierOrderOptions] = useState<
    SupplierOrderOption[]
  >([]);
  const [orderItemsCache, setOrderItemsCache] = useState<
    Record<string, OrderItemReference[]>
  >({});

  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [shipmentsLoading, setShipmentsLoading] = useState(false);
  const [showAddShipment, setShowAddShipment] = useState(false);
  const [shipmentDraft, setShipmentDraft] = useState<ShipmentDraft>(
    EMPTY_SHIPMENT_DRAFT
  );
  const [shipmentSaving, setShipmentSaving] = useState(false);
  const [shipmentMessage, setShipmentMessage] = useState("");
  const [shipmentAddedOrderIds, setShipmentAddedOrderIds] = useState<
    string[]
  >([]);
  const [shipmentItemQty, setShipmentItemQty] = useState<
    Record<string, string>
  >({});
  const [shipmentPdfFile, setShipmentPdfFile] = useState<File | null>(null);
  const [shipmentUploadingId, setShipmentUploadingId] = useState<
    string | null
  >(null);

  useEffect(() => {
    fetchCompanyLogo().then(setCompanyLogo);
  }, []);

  /*
    PERMESSI ECONOMICI

    - view_prices:
      mostra il prezzo unitario.

    - view_inventory_value:
      mostra i valori economici della giacenza
      e della merce in ordine.

    L'account admin mantiene accesso completo.
  */
  useEffect(() => {
    const role =
      localStorage.getItem("magazzino_role");

    let permissions: UserPermissions = {};

    try {
      const saved =
        localStorage.getItem("magazzino_permissions");

      permissions = saved
        ? JSON.parse(saved)
        : {};
    } catch {
      permissions = {};
    }

    const isAdmin = role === "admin";

    setCanViewPrices(
      isAdmin ||
        permissions.view_prices === true
    );

    setCanViewInventoryValue(
      isAdmin ||
        permissions.view_inventory_value === true
    );

    setPermissionsReady(true);
  }, []);

  useEffect(() => {
    if (!permissionsReady) {
      return;
    }

    async function loadData() {
      setLoading(true);

      /*
        PERFORMANCE: queste quattro query sono indipendenti tra
        loro (nessuna ha bisogno del risultato di un'altra), quindi
        le avviamo tutte insieme invece che una dopo l'altra. Prima
        il tempo di apertura della pagina era la SOMMA del tempo di
        ognuna di queste richieste più quella degli articoli più in
        basso; ora gira tutto in parallelo. Restano comunque
        isolate l'una dall'altra (ognuna controlla il proprio
        errore per conto suo): se windshield_enabled o teak_enabled
        non esistono ancora (migrazione non ancora eseguita su
        Supabase) non bloccano le altre.
      */
      const otherQueriesPromise = Promise.all([
        supabase
          .from("suppliers")
          .select("name,upholstery_enabled")
          .eq("id", supplierId)
          .maybeSingle(),
        supabase
          .from("suppliers")
          .select("windshield_enabled")
          .eq("id", supplierId)
          .maybeSingle(),
        supabase
          .from("suppliers")
          .select("teak_enabled")
          .eq("id", supplierId)
          .maybeSingle(),
        supabase
          .from("suppliers")
          .select("bimini_enabled")
          .eq("id", supplierId)
          .maybeSingle(),
        supabase
          .from("suppliers")
          .select("teli_enabled")
          .eq("id", supplierId)
          .maybeSingle(),
        supabase
          .from("suppliers")
          .select("requires_intent_declaration")
          .eq("id", supplierId)
          .maybeSingle(),
        supabase
          .from("orders")
          .select("order_date,received_at")
          .eq("supplier_id", supplierId)
          .eq("status", "received"),
      ]);

      const shouldLoadPriceForItems =
        canViewPrices || canViewInventoryValue;

      let itemsData: Item[] = [];
      let itemsError: { message: string } | null = null;

      if (shouldLoadPriceForItems) {
        const response = await supabase
          .from("items")
          .select(
            "id,code,supplier_code,description,unit,stock,min_stock,price,on_order,image_url,category"
          )
          .eq("supplier_id", supplierId)
          .order("description");

        itemsError = response.error;

        itemsData = (response.data || []).map((item) => ({
          id: String(item.id),
          code: String(item.code || ""),
          supplier_code: item.supplier_code
            ? String(item.supplier_code)
            : null,
          description: String(item.description || ""),
          unit: item.unit ? String(item.unit) : null,
          stock: Number(item.stock || 0),
          min_stock: Number(item.min_stock || 0),
          price: Number(item.price || 0),
          on_order: Number(item.on_order || 0),
          image_url: item.image_url
            ? String(item.image_url)
            : null,
          category: item.category ? String(item.category) : "Altro",
        }));
      } else {
        const response = await supabase
          .from("items")
          .select(
            "id,code,supplier_code,description,unit,stock,min_stock,on_order,image_url,category"
          )
          .eq("supplier_id", supplierId)
          .order("description");

        itemsError = response.error;

        itemsData = (response.data || []).map((item) => ({
          id: String(item.id),
          code: String(item.code || ""),
          supplier_code: item.supplier_code
            ? String(item.supplier_code)
            : null,
          description: String(item.description || ""),
          unit: item.unit ? String(item.unit) : null,
          stock: Number(item.stock || 0),
          min_stock: Number(item.min_stock || 0),
          price: 0,
          on_order: Number(item.on_order || 0),
          image_url: item.image_url
            ? String(item.image_url)
            : null,
          category: item.category ? String(item.category) : "Altro",
        }));
      }

      if (itemsError) {
        console.error(
          "Errore caricamento articoli:",
          itemsError.message
        );
      } else {
        setItems(itemsData);
      }

      const [
        { data: supplier },
        { data: windshieldRow, error: windshieldError },
        { data: teakRow, error: teakError },
        { data: biminiRow, error: biminiError },
        { data: teliRow, error: teliError },
        { data: intentRow, error: intentError },
        { data: deliveredOrders, error: deliveredOrdersError },
      ] = await otherQueriesPromise;

      if (supplier?.name) {
        setSupplierName(supplier.name);
      }

      setUpholsteryEnabled(
        supplier?.upholstery_enabled === true
      );

      setWindshieldEnabled(
        !windshieldError &&
          windshieldRow?.windshield_enabled === true
      );

      setTeakEnabled(
        !teakError && teakRow?.teak_enabled === true
      );

      setBiminiEnabled(
        !biminiError && biminiRow?.bimini_enabled === true
      );

      setTeliEnabled(
        !teliError && teliRow?.teli_enabled === true
      );

      setIntentDeclarationEnabled(
        !intentError && intentRow?.requires_intent_declaration === true
      );

      if (!deliveredOrdersError && deliveredOrders) {
        const leadTimes = deliveredOrders
          .map((row: any) => {
            if (!row.order_date || !row.received_at) {
              return null;
            }

            const orderDate = new Date(row.order_date).getTime();
            const receivedDate = new Date(row.received_at).getTime();

            if (
              !Number.isFinite(orderDate) ||
              !Number.isFinite(receivedDate) ||
              receivedDate < orderDate
            ) {
              return null;
            }

            return (receivedDate - orderDate) / 86400000;
          })
          .filter((value): value is number => value !== null);

        setLeadTimeStats(
          leadTimes.length > 0
            ? {
                avgDays:
                  leadTimes.reduce((sum, value) => sum + value, 0) /
                  leadTimes.length,
                count: leadTimes.length,
              }
            : null
        );
      } else {
        setLeadTimeStats(null);
      }

      setLoading(false);
    }

    loadData();
  }, [
    supplierId,
    permissionsReady,
    canViewPrices,
    canViewInventoryValue,
  ]);

  /*
    PLAFOND / DICHIARAZIONE D'INTENTO (STEP 61)

    Caricata solo se il fornitore la richiede. loadPlafondData()
    viene richiamata anche dopo ogni aggiunta/eliminazione di una
    dichiarazione, per tenere la cifra disponibile sempre aggiornata.
  */
  const loadPlafondData = useCallback(async () => {
    setPlafondLoading(true);

    const [{ data: declRows, error: declError }, status] = await Promise.all([
      supabase
        .from("supplier_intent_declarations")
        .select("id,declaration_number,valid_from,valid_to,plafond_amount,note")
        .eq("supplier_id", supplierId)
        .order("valid_from", { ascending: false }),
      computePlafondStatus(supplierId),
    ]);

    if (!declError) {
      setIntentDeclarations(
        ((declRows || []) as IntentDeclarationRow[]).map((row) => ({
          id: String(row.id),
          declaration_number: String(row.declaration_number || ""),
          valid_from: String(row.valid_from || ""),
          valid_to: row.valid_to ? String(row.valid_to) : null,
          plafond_amount: Number(row.plafond_amount || 0),
          note: row.note ? String(row.note) : null,
        }))
      );
    }

    setPlafondStatus(status);
    setPlafondLoading(false);
  }, [supplierId]);

  useEffect(() => {
    if (!intentDeclarationEnabled) {
      setIntentDeclarations([]);
      setPlafondStatus(null);
      return;
    }

    loadPlafondData();
  }, [intentDeclarationEnabled, loadPlafondData]);

  async function addDeclaration() {
    const number = declarationDraft.declaration_number.trim();
    const validFrom = declarationDraft.valid_from.trim();
    const validTo = declarationDraft.valid_to.trim();
    const amount = Number(declarationDraft.plafond_amount);

    if (!number) {
      setDeclarationMessage("Inserisci il numero della dichiarazione.");
      return;
    }

    if (!validFrom) {
      setDeclarationMessage("Inserisci la data di inizio validità.");
      return;
    }

    if (!Number.isFinite(amount) || amount <= 0) {
      setDeclarationMessage("Inserisci un importo plafond valido.");
      return;
    }

    setDeclarationSaving(true);
    setDeclarationMessage("");

    const { error } = await supabase
      .from("supplier_intent_declarations")
      .insert({
        supplier_id: supplierId,
        declaration_number: number,
        valid_from: validFrom,
        valid_to: validTo || null,
        plafond_amount: amount,
        note: declarationDraft.note.trim() || null,
      });

    if (error) {
      setDeclarationMessage("Errore: " + error.message);
      setDeclarationSaving(false);
      return;
    }

    setDeclarationDraft(EMPTY_DECLARATION_DRAFT);
    setShowAddDeclaration(false);
    setDeclarationSaving(false);
    await loadPlafondData();
  }

  async function deleteDeclaration(id: string) {
    const confirmed = confirm(
      "Eliminare questa dichiarazione? L'operazione non si può annullare."
    );

    if (!confirmed) return;

    const { error } = await supabase
      .from("supplier_intent_declarations")
      .delete()
      .eq("id", id);

    if (error) {
      alert("Errore: " + error.message);
      return;
    }

    await loadPlafondData();
  }

  /*
    FATTURE (STEP 61)

    Indipendenti dal plafond: utili per qualsiasi fornitore, non
    solo per chi richiede la dichiarazione d'intento. Una fattura
    è collegata al fornitore (non a un singolo ordine) perché può
    coprire più DDT insieme, anche di ordini diversi dello stesso
    fornitore (fattura riepilogativa).
  */
  const loadInvoiceData = useCallback(async () => {
    setInvoicesLoading(true);

    const [{ invoices: loadedInvoices }, loadedOrderOptions] =
      await Promise.all([
        loadSupplierInvoiceData(supplierId),
        loadSupplierOrderOptions(supplierId),
      ]);

    setInvoices(loadedInvoices);
    setSupplierOrderOptions(loadedOrderOptions);
    setInvoicesLoading(false);
  }, [supplierId]);

  useEffect(() => {
    loadInvoiceData();
  }, [loadInvoiceData]);

  function openAddInvoice() {
    if (showAddInvoice) {
      setShowAddInvoice(false);
      return;
    }

    setAddedOrderIds([]);
    setInvoiceItemQty({});
    setShowAddInvoice(true);
  }

  async function addOrderToInvoiceDraft(orderId: string) {
    setAddedOrderIds((prev) =>
      prev.includes(orderId) ? prev : [...prev, orderId]
    );

    if (!orderItemsCache[orderId]) {
      const items = await loadOrderItemsReference(orderId);
      setOrderItemsCache((prev) => ({ ...prev, [orderId]: items }));
    }
  }

  function removeOrderFromInvoiceDraft(orderId: string) {
    setAddedOrderIds((prev) => prev.filter((id) => id !== orderId));

    const itemsOfOrder = orderItemsCache[orderId] || [];
    const idsToRemove = new Set(itemsOfOrder.map((item) => item.id));

    setInvoiceItemQty((prev) => {
      const next = { ...prev };
      idsToRemove.forEach((id) => {
        delete next[id];
      });
      return next;
    });
  }

  async function addInvoice() {
    const number = invoiceDraft.invoice_number.trim();
    const date = invoiceDraft.invoice_date.trim();

    if (!number) {
      setInvoiceMessage("Inserisci il numero della fattura.");
      return;
    }

    if (!date) {
      setInvoiceMessage("Inserisci la data della fattura.");
      return;
    }

    setInvoiceSaving(true);
    setInvoiceMessage("");

    const amountValue = invoiceDraft.amount.trim()
      ? Number(invoiceDraft.amount)
      : null;

    const itemQtyById: Record<string, number> = {};

    Object.entries(invoiceItemQty).forEach(([id, value]) => {
      const qty = Number(value) || 0;
      if (qty > 0) itemQtyById[id] = qty;
    });

    const { error } = await createInvoice(
      supplierId,
      {
        invoice_number: number,
        invoice_date: date,
        archive_code: invoiceDraft.archive_code.trim() || null,
        amount: amountValue,
        note: invoiceDraft.note.trim() || null,
      },
      itemQtyById
    );

    if (error) {
      setInvoiceMessage("Errore: " + error);
      setInvoiceSaving(false);
      await loadInvoiceData();
      return;
    }

    setInvoiceDraft(EMPTY_INVOICE_DRAFT);
    setInvoiceItemQty({});
    setAddedOrderIds([]);
    setShowAddInvoice(false);
    setInvoiceSaving(false);
    // La cache degli articoli ha le quantita' gia' fatturate ormai
    // vecchie per gli articoli appena fatturati: la svuoto cosi' la
    // prossima volta che si apre un ordine viene ricaricata aggiornata.
    setOrderItemsCache({});
    await loadInvoiceData();
  }

  async function deleteInvoice(id: string) {
    const confirmed = confirm(
      "Eliminare questa fattura? Gli articoli collegati torneranno \"da fatturare\". L'operazione non si può annullare."
    );

    if (!confirmed) return;

    const { error } = await deleteInvoiceById(id);

    if (error) {
      alert("Errore: " + error);
      return;
    }

    /*
      Gli articoli della fattura eliminata tornano "da fatturare",
      ma la cache locale (usata per il flag "invoiced" nei checkbox)
      non lo sa ancora. Se il modulo e' aperto con ordini gia'
      aggiunti li ricarico subito, cosi' lo sblocco si vede senza
      dover riaprire il modulo; altrimenti svuoto la cache e si
      ricarica da sola alla prossima apertura.
    */
    if (addedOrderIds.length > 0) {
      const refreshedEntries = await Promise.all(
        addedOrderIds.map(
          async (oid) => [oid, await loadOrderItemsReference(oid)] as const
        )
      );

      setOrderItemsCache(Object.fromEntries(refreshedEntries));
    } else {
      setOrderItemsCache({});
    }

    await loadInvoiceData();
  }

  async function loadInvoiceFromShipment(shipmentId: string) {
    const shipment = shipments.find((item) => item.id === shipmentId);

    if (!shipment) return;

    if (shipment.items.length === 0) {
      setInvoiceMessage(
        "Questo DDT non ha articoli collegati (probabilmente creato prima dell'aggiornamento): aggiungi gli articoli a mano qui sotto."
      );
      return;
    }

    setInvoiceMessage("");

    const neededOrderIds = Array.from(
      new Set(shipment.items.map((item) => item.order_id))
    );

    setAddedOrderIds((prev) =>
      Array.from(new Set([...prev, ...neededOrderIds]))
    );

    await Promise.all(
      neededOrderIds
        .filter((orderId) => !orderItemsCache[orderId])
        .map(async (orderId) => {
          const items = await loadOrderItemsReference(orderId);
          setOrderItemsCache((prev) => ({ ...prev, [orderId]: items }));
        })
    );

    setInvoiceItemQty((prev) => {
      const next = { ...prev };
      shipment.items.forEach((item) => {
        next[item.id] = String(item.qty_arrived);
      });
      return next;
    });
  }

  /*
    DDT (STEP 61 + STEP 64 + STEP 65)

    Collegato al fornitore, come le fatture: può coprire articoli
    di più ordini diversi insieme. È un registro documentale della
    consegna fisica (numero, data, codice archivio, articoli con
    quantità arrivata, PDF della scansione originale): non tocca
    received_qty dell'ordine, gestito da "Ricezione merce".
  */
  const loadShipmentData = useCallback(async () => {
    setShipmentsLoading(true);

    const { shipments: loadedShipments } = await loadSupplierShipmentData(
      supplierId
    );

    setShipments(loadedShipments);
    setShipmentsLoading(false);
  }, [supplierId]);

  useEffect(() => {
    loadShipmentData();
  }, [loadShipmentData]);

  function openAddShipment() {
    if (showAddShipment) {
      setShowAddShipment(false);
      return;
    }

    setShipmentAddedOrderIds([]);
    setShipmentItemQty({});
    setShipmentPdfFile(null);
    setShowAddShipment(true);
  }

  async function addOrderToShipmentDraft(orderId: string) {
    setShipmentAddedOrderIds((prev) =>
      prev.includes(orderId) ? prev : [...prev, orderId]
    );

    if (!orderItemsCache[orderId]) {
      const items = await loadOrderItemsReference(orderId);
      setOrderItemsCache((prev) => ({ ...prev, [orderId]: items }));
    }
  }

  function removeOrderFromShipmentDraft(orderId: string) {
    setShipmentAddedOrderIds((prev) => prev.filter((id) => id !== orderId));

    const itemsOfOrder = orderItemsCache[orderId] || [];
    const idsToRemove = new Set(itemsOfOrder.map((item) => item.id));

    setShipmentItemQty((prev) => {
      const next = { ...prev };
      idsToRemove.forEach((id) => delete next[id]);
      return next;
    });
  }

  async function addShipment() {
    const number = shipmentDraft.ddt_number.trim();
    const date = shipmentDraft.ddt_date.trim();

    if (!number) {
      setShipmentMessage("Inserisci il numero del DDT.");
      return;
    }

    if (!date) {
      setShipmentMessage("Inserisci la data del DDT.");
      return;
    }

    setShipmentSaving(true);
    setShipmentMessage("");

    const itemQtyById: Record<string, number> = {};

    Object.entries(shipmentItemQty).forEach(([id, value]) => {
      const qty = Number(value) || 0;
      if (qty > 0) itemQtyById[id] = qty;
    });

    const { id: newId, error } = await createShipment(
      supplierId,
      {
        ddt_number: number,
        ddt_date: date,
        archive_code: shipmentDraft.archive_code.trim() || null,
        note: shipmentDraft.note.trim() || null,
      },
      itemQtyById
    );

    if (error && !newId) {
      setShipmentMessage("Errore: " + error);
      setShipmentSaving(false);
      return;
    }

    let warning = error || "";

    if (newId && shipmentPdfFile) {
      const uploadErrorMessage = await uploadShipmentPdf(
        newId,
        supplierId,
        shipmentPdfFile
      );

      if (uploadErrorMessage) {
        warning =
          (warning ? warning + " " : "") +
          "Errore nel caricare il PDF: " +
          uploadErrorMessage;
      }
    }

    setShipmentMessage(warning);
    setShipmentDraft(EMPTY_SHIPMENT_DRAFT);
    setShipmentAddedOrderIds([]);
    setShipmentItemQty({});
    setShipmentPdfFile(null);
    setShowAddShipment(false);
    setShipmentSaving(false);
    await loadShipmentData();
  }

  async function addPdfToShipment(shipmentId: string, file: File) {
    setShipmentUploadingId(shipmentId);

    const errorMessage = await uploadShipmentPdf(shipmentId, supplierId, file);

    setShipmentUploadingId(null);

    if (errorMessage) {
      alert("Errore nel caricare il PDF: " + errorMessage);
      return;
    }

    await loadShipmentData();
  }

  async function deleteShipment(id: string) {
    const confirmed = confirm(
      "Eliminare questo DDT? L'operazione non si può annullare."
    );

    if (!confirmed) return;

    const { error } = await deleteShipmentById(id);

    if (error) {
      alert("Errore: " + error);
      return;
    }

    await loadShipmentData();
  }

  /*
    OPZIONI TAPPEZZERIA (colore, dettagli e loghi, cucitura,
    trapuntatura) per il "+ Registra kit" rapido da questa
    schermata, senza dover aprire Gestione Tappezzerie.
  */
  useEffect(() => {
    if (!upholsteryEnabled) {
      setUpholsteryOptions(EMPTY_UPHOLSTERY_GROUPS);
      return;
    }

    async function loadUpholsteryOptions() {
      const { data, error } = await supabase
        .from("upholstery_options")
        .select("id,option_type,name")
        .eq("supplier_id", supplierId)
        .eq("active", true)
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true });

      if (error) return;

      const groups: UpholsteryOptionGroups = {
        color: [],
        details_logos: [],
        stitching: [],
        quilting: [],
      };

      for (const row of data || []) {
        const type = String((row as any).option_type) as UpholsteryOptionType;
        if (!groups[type]) continue;
        groups[type].push({
          id: String((row as any).id),
          option_type: type,
          name: String((row as any).name || ""),
        });
      }

      setUpholsteryOptions(groups);
    }

    loadUpholsteryOptions();
  }, [supplierId, upholsteryEnabled]);

  /*
    RICHIESTE APERTE DEI BATTELLI (tappezzeria ancora senza
    kit assegnato): usate nel "+ Registra kit" per collegare
    subito il kit appena creato a un battello in attesa,
    invece di lasciarlo semplicemente in giacenza.
  */
  useEffect(() => {
    if (!upholsteryEnabled) {
      setOpenBoatRequests([]);
      return;
    }

    async function loadOpenBoatRequests() {
      const { data, error } = await supabase
        .from("production_boat_upholstery")
        .select("id,item_id,color,production_boats(order_number,model_boat)")
        .eq("supplier_id", supplierId)
        .is("kit_id", null);

      if (error) return;

      setOpenBoatRequests(
        (data || []).map((row: any) => ({
          id: String(row.id),
          itemId: String(row.item_id),
          boatOrderNumber: String(row.production_boats?.order_number || "?"),
          boatModel: String(row.production_boats?.model_boat || ""),
          color: String(row.color || ""),
        }))
      );
    }

    loadOpenBoatRequests();
  }, [supplierId, upholsteryEnabled]);

  /*
    OPZIONI BIMINI (colore) per il "+ Registra kit" rapido da
    questa schermata, senza dover aprire Gestione Bimini.
  */
  useEffect(() => {
    if (!biminiEnabled) {
      setBiminiOptions([]);
      return;
    }

    async function loadBiminiOptions() {
      const { data, error } = await supabase
        .from("bimini_options")
        .select("id,name")
        .eq("supplier_id", supplierId)
        .eq("active", true)
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true });

      if (error) return;

      setBiminiOptions(
        (data || []).map((row: any) => ({
          id: String(row.id),
          name: String(row.name || ""),
        }))
      );
    }

    loadBiminiOptions();
  }, [supplierId, biminiEnabled]);

  /*
    RICHIESTE APERTE DEI BATTELLI PER BIMINI (ancora senza kit
    assegnato): usate nel "+ Registra kit" per collegare subito
    il kit appena creato a un battello in attesa.
  */
  useEffect(() => {
    if (!biminiEnabled) {
      setOpenBoatBiminiRequests([]);
      return;
    }

    async function loadOpenBoatBiminiRequests() {
      const { data, error } = await supabase
        .from("production_boat_bimini")
        .select("id,item_id,color,production_boats(order_number,model_boat)")
        .eq("supplier_id", supplierId)
        .is("kit_id", null);

      if (error) return;

      setOpenBoatBiminiRequests(
        (data || []).map((row: any) => ({
          id: String(row.id),
          itemId: String(row.item_id),
          boatOrderNumber: String(row.production_boats?.order_number || "?"),
          boatModel: String(row.production_boats?.model_boat || ""),
          color: String(row.color || ""),
        }))
      );
    }

    loadOpenBoatBiminiRequests();
  }, [supplierId, biminiEnabled]);

  function boatRequestsFor(itemId: string) {
    return openBoatRequests.filter(
      (request) => request.itemId === itemId
    );
  }

  function boatBiminiRequestsFor(itemId: string) {
    return openBoatBiminiRequests.filter(
      (request) => request.itemId === itemId
    );
  }

  /*
    OPZIONI TELI (colore) per il "+ Registra kit" rapido da
    questa schermata, senza dover aprire Gestione Teli.
  */
  useEffect(() => {
    if (!teliEnabled) {
      setTeliOptions([]);
      return;
    }

    async function loadTeliOptions() {
      const { data, error } = await supabase
        .from("teli_options")
        .select("id,name")
        .eq("supplier_id", supplierId)
        .eq("active", true)
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true });

      if (error) return;

      setTeliOptions(
        (data || []).map((row: any) => ({
          id: String(row.id),
          name: String(row.name || ""),
        }))
      );
    }

    loadTeliOptions();
  }, [supplierId, teliEnabled]);

  /*
    RICHIESTE APERTE DEI BATTELLI PER TELI (ancora senza kit
    assegnato): usate nel "+ Registra kit" per collegare subito
    il kit appena creato a un battello in attesa.
  */
  useEffect(() => {
    if (!teliEnabled) {
      setOpenBoatTeliRequests([]);
      return;
    }

    async function loadOpenBoatTeliRequests() {
      const { data, error } = await supabase
        .from("production_boat_teli")
        .select("id,item_id,tipo,color,production_boats(order_number,model_boat)")
        .eq("supplier_id", supplierId)
        .is("kit_id", null);

      if (error) return;

      setOpenBoatTeliRequests(
        (data || []).map((row: any) => ({
          id: String(row.id),
          itemId: String(row.item_id),
          tipo: String(row.tipo || ""),
          boatOrderNumber: String(row.production_boats?.order_number || "?"),
          boatModel: String(row.production_boats?.model_boat || ""),
          color: String(row.color || ""),
        }))
      );
    }

    loadOpenBoatTeliRequests();
  }, [supplierId, teliEnabled]);

  function boatTeliRequestsFor(itemId: string, tipo: string) {
    return openBoatTeliRequests.filter(
      (request) => request.itemId === itemId && request.tipo === tipo
    );
  }

  async function openKitEditor(item: Item) {
    setOpenKitItemId(item.id);
    setKitMessage("");
    setKitError("");
    setKitDraft({
      matricola: "",
      scannerCode: item.code,
      unitPrice: item.price > 0 ? String(item.price) : "",
      color: upholsteryOptions.color[0]?.name || "",
      detailsLogos: upholsteryOptions.details_logos[0]?.name || "",
      stitching: upholsteryOptions.stitching[0]?.name || "",
      quilting: upholsteryOptions.quilting[0]?.name || "",
      note: "",
      boatUpholsteryId: "",
    });

    const { data, error } = await supabase.rpc(
      "next_upholstery_matricola",
      { p_supplier_id: supplierId }
    );

    if (!error && data !== null && data !== undefined) {
      setKitDraft((current) => ({ ...current, matricola: String(data) }));
    }
  }

  function closeKitEditor() {
    setOpenKitItemId("");
    setKitMessage("");
    setKitError("");
  }

  function hasUpholsteryChoices() {
    return (
      upholsteryOptions.color.length > 0 &&
      upholsteryOptions.details_logos.length > 0 &&
      upholsteryOptions.stitching.length > 0 &&
      upholsteryOptions.quilting.length > 0
    );
  }

  async function saveKit(item: Item) {
    setKitMessage("");
    setKitError("");

    const matricolaNumber = Number(kitDraft.matricola);

    if (
      !Number.isInteger(matricolaNumber) ||
      matricolaNumber < 1 ||
      matricolaNumber > 10000
    ) {
      setKitError("La Matricola Kit deve essere un numero da 1 a 10000.");
      return;
    }

    if (!kitDraft.scannerCode.trim()) {
      setKitError("Inserisci il Codice scanner.");
      return;
    }

    const priceNumber = Number(
      kitDraft.unitPrice.trim().replace(",", ".")
    );

    if (!Number.isFinite(priceNumber) || priceNumber <= 0) {
      setKitError("Inserisci il prezzo del kit, maggiore di zero.");
      return;
    }

    if (
      !kitDraft.color ||
      !kitDraft.detailsLogos ||
      !kitDraft.stitching ||
      !kitDraft.quilting
    ) {
      setKitError("Seleziona Colore, Dettagli e loghi, Cucitura e Trapuntatura.");
      return;
    }

    setKitSaving(true);

    const { error } = await supabase.rpc("create_upholstery_stock_kit", {
      p_supplier_id: supplierId,
      p_item_id: item.id,
      p_matricola: matricolaNumber,
      p_scanner_code: kitDraft.scannerCode.trim(),
      p_unit_price: priceNumber,
      p_color: kitDraft.color,
      p_details_logos: kitDraft.detailsLogos,
      p_stitching: kitDraft.stitching,
      p_quilting: kitDraft.quilting,
      p_note: kitDraft.note.trim() || null,
    });

    if (error) {
      const lower = error.message.toLowerCase();

      if (
        lower.includes("matricola") ||
        lower.includes("duplicate") ||
        lower.includes("unique")
      ) {
        setKitError(
          "Questa Matricola Kit è già utilizzata. Verrà proposto un altro numero."
        );
      } else {
        setKitError("Errore inserimento kit: " + error.message);
      }

      const { data: retryMatricola } = await supabase.rpc(
        "next_upholstery_matricola",
        { p_supplier_id: supplierId }
      );

      if (retryMatricola !== null && retryMatricola !== undefined) {
        setKitDraft((current) => ({
          ...current,
          matricola: String(retryMatricola),
        }));
      }

      setKitSaving(false);
      return;
    }

    setItems((current) =>
      current.map((row) =>
        row.id === item.id ? { ...row, stock: row.stock + 1 } : row
      )
    );

    let assignedBoatLabel = "";

    if (kitDraft.boatUpholsteryId) {
      const { data: createdKit } = await supabase
        .from("upholstery_kits")
        .select("id")
        .eq("supplier_id", supplierId)
        .eq("matricola", matricolaNumber)
        .maybeSingle();

      if (createdKit?.id) {
        const { error: assignError } = await supabase.rpc(
          "assign_upholstery_kit_to_boat",
          {
            p_kit_id: createdKit.id,
            p_boat_upholstery_id: kitDraft.boatUpholsteryId,
          }
        );

        if (!assignError) {
          setItems((current) =>
            current.map((row) =>
              row.id === item.id
                ? { ...row, stock: row.stock - 1 }
                : row
            )
          );

          const matchedRequest = openBoatRequests.find(
            (request) => request.id === kitDraft.boatUpholsteryId
          );

          assignedBoatLabel = matchedRequest
            ? ` Assegnato subito al battello N. ${matchedRequest.boatOrderNumber}.`
            : " Assegnato subito al battello selezionato.";

          setOpenBoatRequests((current) =>
            current.filter(
              (request) => request.id !== kitDraft.boatUpholsteryId
            )
          );
        } else {
          assignedBoatLabel =
            " Il kit è stato creato ma l'assegnazione al battello non è riuscita: puoi assegnarlo manualmente dalla scheda del battello.";
        }
      }
    } else {
      // Nessuna scelta manuale: assegna in automatico al battello in
      // attesa con la consegna richiesta più vicina (se ce n'è uno),
      // liberando un'eventuale riga d'ordine già prenotata per quel
      // battello e ridandola in automatico al battello successivo.
      const { data: createdKit } = await supabase
        .from("upholstery_kits")
        .select("id")
        .eq("supplier_id", supplierId)
        .eq("matricola", matricolaNumber)
        .maybeSingle();

      if (createdKit?.id) {
        const { data: assignedRequestId, error: priorityError } =
          await supabase.rpc("assign_stock_kit_by_priority", {
            p_kit_id: createdKit.id,
          });

        if (!priorityError && assignedRequestId) {
          setItems((current) =>
            current.map((row) =>
              row.id === item.id
                ? { ...row, stock: row.stock - 1 }
                : row
            )
          );

          const matchedRequest = openBoatRequests.find(
            (request) => request.id === assignedRequestId
          );

          assignedBoatLabel = matchedRequest
            ? ` Assegnato in automatico al battello N. ${matchedRequest.boatOrderNumber} (consegna più vicina).`
            : " Assegnato in automatico al battello con la consegna più vicina.";

          setOpenBoatRequests((current) =>
            current.filter(
              (request) => request.id !== assignedRequestId
            )
          );
        }
      }
    }

    setKitMessage(
      `Kit #${matricolaNumber} inserito in giacenza. Giacenza articolo aumentata di 1.${assignedBoatLabel}`
    );

    setKitDraft((current) => ({
      ...current,
      unitPrice: "",
      note: "",
      boatUpholsteryId: "",
    }));

    const { data: nextMatricola } = await supabase.rpc(
      "next_upholstery_matricola",
      { p_supplier_id: supplierId }
    );

    if (nextMatricola !== null && nextMatricola !== undefined) {
      setKitDraft((current) => ({
        ...current,
        matricola: String(nextMatricola),
      }));
    }

    setKitSaving(false);
  }

  async function updateItemCategory(itemId: string, category: string) {
    setItems((current) =>
      current.map((row) =>
        row.id === itemId ? { ...row, category } : row
      )
    );

    await supabase
      .from("items")
      .update({ category })
      .eq("id", itemId);
  }

  async function openBiminiKitEditor(item: Item) {
    setOpenKitItemId(item.id);
    setKitMessage("");
    setKitError("");
    setBiminiKitDraft({
      matricola: "",
      scannerCode: item.code,
      unitPrice: item.price > 0 ? String(item.price) : "",
      color: biminiOptions[0]?.name || "",
      note: "",
      boatBiminiId: "",
    });

    const { data, error } = await supabase.rpc(
      "next_bimini_matricola",
      { p_supplier_id: supplierId }
    );

    if (!error && data !== null && data !== undefined) {
      setBiminiKitDraft((current) => ({ ...current, matricola: String(data) }));
    }
  }

  function hasBiminiChoices() {
    return biminiOptions.length > 0;
  }

  async function saveBiminiKit(item: Item) {
    setKitMessage("");
    setKitError("");

    const matricolaNumber = Number(biminiKitDraft.matricola);

    if (
      !Number.isInteger(matricolaNumber) ||
      matricolaNumber < 1 ||
      matricolaNumber > 10000
    ) {
      setKitError("La Matricola Kit deve essere un numero da 1 a 10000.");
      return;
    }

    if (!biminiKitDraft.scannerCode.trim()) {
      setKitError("Inserisci il Codice scanner.");
      return;
    }

    const priceNumber = Number(
      biminiKitDraft.unitPrice.trim().replace(",", ".")
    );

    if (!Number.isFinite(priceNumber) || priceNumber <= 0) {
      setKitError("Inserisci il prezzo del kit, maggiore di zero.");
      return;
    }

    if (!biminiKitDraft.color) {
      setKitError("Seleziona il Colore.");
      return;
    }

    setKitSaving(true);

    const { error } = await supabase.rpc("create_bimini_stock_kit", {
      p_supplier_id: supplierId,
      p_item_id: item.id,
      p_matricola: matricolaNumber,
      p_scanner_code: biminiKitDraft.scannerCode.trim(),
      p_unit_price: priceNumber,
      p_color: biminiKitDraft.color,
      p_note: biminiKitDraft.note.trim() || null,
    });

    if (error) {
      const lower = error.message.toLowerCase();

      if (
        lower.includes("matricola") ||
        lower.includes("duplicate") ||
        lower.includes("unique")
      ) {
        setKitError(
          "Questa Matricola Kit è già utilizzata. Verrà proposto un altro numero."
        );
      } else {
        setKitError("Errore inserimento kit: " + error.message);
      }

      const { data: retryMatricola } = await supabase.rpc(
        "next_bimini_matricola",
        { p_supplier_id: supplierId }
      );

      if (retryMatricola !== null && retryMatricola !== undefined) {
        setBiminiKitDraft((current) => ({
          ...current,
          matricola: String(retryMatricola),
        }));
      }

      setKitSaving(false);
      return;
    }

    setItems((current) =>
      current.map((row) =>
        row.id === item.id ? { ...row, stock: row.stock + 1 } : row
      )
    );

    let assignedBoatLabel = "";

    if (biminiKitDraft.boatBiminiId) {
      const { data: createdKit } = await supabase
        .from("bimini_kits")
        .select("id")
        .eq("supplier_id", supplierId)
        .eq("matricola", matricolaNumber)
        .maybeSingle();

      if (createdKit?.id) {
        const { error: assignError } = await supabase.rpc(
          "assign_bimini_kit_to_boat",
          {
            p_kit_id: createdKit.id,
            p_boat_bimini_id: biminiKitDraft.boatBiminiId,
          }
        );

        if (!assignError) {
          setItems((current) =>
            current.map((row) =>
              row.id === item.id
                ? { ...row, stock: row.stock - 1 }
                : row
            )
          );

          const matchedRequest = openBoatBiminiRequests.find(
            (request) => request.id === biminiKitDraft.boatBiminiId
          );

          assignedBoatLabel = matchedRequest
            ? ` Assegnato subito al battello N. ${matchedRequest.boatOrderNumber}.`
            : " Assegnato subito al battello selezionato.";

          setOpenBoatBiminiRequests((current) =>
            current.filter(
              (request) => request.id !== biminiKitDraft.boatBiminiId
            )
          );
        } else {
          assignedBoatLabel =
            " Il kit è stato creato ma l'assegnazione al battello non è riuscita: puoi assegnarlo manualmente dalla scheda del battello.";
        }
      }
    }

    setKitMessage(
      `Kit #${matricolaNumber} inserito in giacenza. Giacenza articolo aumentata di 1.${assignedBoatLabel}`
    );

    setBiminiKitDraft((current) => ({
      ...current,
      unitPrice: "",
      note: "",
      boatBiminiId: "",
    }));

    const { data: nextMatricola } = await supabase.rpc(
      "next_bimini_matricola",
      { p_supplier_id: supplierId }
    );

    if (nextMatricola !== null && nextMatricola !== undefined) {
      setBiminiKitDraft((current) => ({
        ...current,
        matricola: String(nextMatricola),
      }));
    }

    setKitSaving(false);
  }

  async function openTeliKitEditor(item: Item) {
    setOpenKitItemId(item.id);
    setKitMessage("");
    setKitError("");
    setTeliKitDraft({
      tipo: TELI_TIPI[0],
      matricola: "",
      scannerCode: item.code,
      unitPrice: item.price > 0 ? String(item.price) : "",
      color: teliOptions[0]?.name || "",
      note: "",
      boatTeliId: "",
    });

    const { data, error } = await supabase.rpc(
      "next_teli_matricola",
      { p_supplier_id: supplierId }
    );

    if (!error && data !== null && data !== undefined) {
      setTeliKitDraft((current) => ({ ...current, matricola: String(data) }));
    }
  }

  function hasTeliChoices() {
    return teliOptions.length > 0;
  }

  async function saveTeliKit(item: Item) {
    setKitMessage("");
    setKitError("");

    if (!TELI_TIPI.includes(teliKitDraft.tipo as (typeof TELI_TIPI)[number])) {
      setKitError("Seleziona il Tipo.");
      return;
    }

    const matricolaNumber = Number(teliKitDraft.matricola);

    if (
      !Number.isInteger(matricolaNumber) ||
      matricolaNumber < 1 ||
      matricolaNumber > 10000
    ) {
      setKitError("La Matricola Kit deve essere un numero da 1 a 10000.");
      return;
    }

    if (!teliKitDraft.scannerCode.trim()) {
      setKitError("Inserisci il Codice scanner.");
      return;
    }

    const priceNumber = Number(
      teliKitDraft.unitPrice.trim().replace(",", ".")
    );

    if (!Number.isFinite(priceNumber) || priceNumber <= 0) {
      setKitError("Inserisci il prezzo del kit, maggiore di zero.");
      return;
    }

    if (!teliKitDraft.color) {
      setKitError("Seleziona il Colore.");
      return;
    }

    setKitSaving(true);

    const { error } = await supabase.rpc("create_teli_stock_kit", {
      p_supplier_id: supplierId,
      p_item_id: item.id,
      p_tipo: teliKitDraft.tipo,
      p_matricola: matricolaNumber,
      p_scanner_code: teliKitDraft.scannerCode.trim(),
      p_unit_price: priceNumber,
      p_color: teliKitDraft.color,
      p_note: teliKitDraft.note.trim() || null,
    });

    if (error) {
      const lower = error.message.toLowerCase();

      if (
        lower.includes("matricola") ||
        lower.includes("duplicate") ||
        lower.includes("unique")
      ) {
        setKitError(
          "Questa Matricola Kit è già utilizzata. Verrà proposto un altro numero."
        );
      } else {
        setKitError("Errore inserimento kit: " + error.message);
      }

      const { data: retryMatricola } = await supabase.rpc(
        "next_teli_matricola",
        { p_supplier_id: supplierId }
      );

      if (retryMatricola !== null && retryMatricola !== undefined) {
        setTeliKitDraft((current) => ({
          ...current,
          matricola: String(retryMatricola),
        }));
      }

      setKitSaving(false);
      return;
    }

    setItems((current) =>
      current.map((row) =>
        row.id === item.id ? { ...row, stock: row.stock + 1 } : row
      )
    );

    let assignedBoatLabel = "";

    if (teliKitDraft.boatTeliId) {
      const { data: createdKit } = await supabase
        .from("teli_kits")
        .select("id")
        .eq("supplier_id", supplierId)
        .eq("matricola", matricolaNumber)
        .maybeSingle();

      if (createdKit?.id) {
        const { error: assignError } = await supabase.rpc(
          "assign_teli_kit_to_boat",
          {
            p_kit_id: createdKit.id,
            p_boat_teli_id: teliKitDraft.boatTeliId,
          }
        );

        if (!assignError) {
          setItems((current) =>
            current.map((row) =>
              row.id === item.id
                ? { ...row, stock: row.stock - 1 }
                : row
            )
          );

          const matchedRequest = openBoatTeliRequests.find(
            (request) => request.id === teliKitDraft.boatTeliId
          );

          assignedBoatLabel = matchedRequest
            ? ` Assegnato subito al battello N. ${matchedRequest.boatOrderNumber}.`
            : " Assegnato subito al battello selezionato.";

          setOpenBoatTeliRequests((current) =>
            current.filter(
              (request) => request.id !== teliKitDraft.boatTeliId
            )
          );
        } else {
          assignedBoatLabel =
            " Il kit è stato creato ma l'assegnazione al battello non è riuscita: puoi assegnarlo manualmente dalla scheda del battello.";
        }
      }
    }

    setKitMessage(
      `Kit #${matricolaNumber} inserito in giacenza. Giacenza articolo aumentata di 1.${assignedBoatLabel}`
    );

    setTeliKitDraft((current) => ({
      ...current,
      unitPrice: "",
      note: "",
      boatTeliId: "",
    }));

    const { data: nextMatricola } = await supabase.rpc(
      "next_teli_matricola",
      { p_supplier_id: supplierId }
    );

    if (nextMatricola !== null && nextMatricola !== undefined) {
      setTeliKitDraft((current) => ({
        ...current,
        matricola: String(nextMatricola),
      }));
    }

    setKitSaving(false);
  }

  function isLowStock(item: Item) {
    return item.min_stock > 0 && item.stock <= item.min_stock;
  }

  const totals = useMemo(() => {
    const totalMagazzino = items.reduce(
      (sum, item) => sum + item.stock * item.price,
      0
    );

    const totalOrdine = items.reduce(
      (sum, item) => sum + item.on_order * item.price,
      0
    );

    const lowStock = items.filter(isLowStock).length;

    return {
      totalMagazzino,
      totalOrdine,
      lowStock,
      totalItems: items.length,
    };
  }, [items]);

  /*
    SDOPPIAMENTO TAPPEZZERIA / BIMINI / TELI (solo per fornitori
    con almeno 2 moduli attivi, es. D'Amico che li ha tutti e 3):
    "pagine" di magazzino nella stessa schermata, a tab, per non
    mostrare più i campi Colore/Dettagli/Cucitura della
    tappezzeria su un articolo Bimini o Teli. La categorizzazione
    usa il campo libero items.category ("Tappezzeria" / "Bimini" /
    "Teli" / resto in "Altri articoli"), modificabile al volo dal
    menu Categoria in tabella.
  */
  const enabledModuleCount =
    (upholsteryEnabled ? 1 : 0) +
    (biminiEnabled ? 1 : 0) +
    (teliEnabled ? 1 : 0);

  const showCategorySplit = enabledModuleCount >= 2;
  const isBiminiTabActive =
    showCategorySplit && itemCategoryTab === "bimini";
  const isTeliTabActive =
    showCategorySplit && itemCategoryTab === "teli";

  const showActionsColumn = showCategorySplit
    ? itemCategoryTab !== "altri"
    : upholsteryEnabled;

  const filteredItems = useMemo(() => {
    const text = search.trim().toLowerCase();

    return items.filter((item) => {
      const matchesCategoryTab =
        !showCategorySplit ||
        (itemCategoryTab === "tappezzeria"
          ? item.category === "Tappezzeria"
          : itemCategoryTab === "bimini"
          ? item.category === "Bimini"
          : itemCategoryTab === "teli"
          ? item.category === "Teli"
          : item.category !== "Tappezzeria" &&
            item.category !== "Bimini" &&
            item.category !== "Teli");

      const matchesSearch =
        !text ||
        item.description?.toLowerCase().includes(text) ||
        item.code?.toLowerCase().includes(text) ||
        item.supplier_code?.toLowerCase().includes(text);

      const matchesLowStock =
        !onlyLowStock || isLowStock(item);

      return matchesCategoryTab && matchesSearch && matchesLowStock;
    });
  }, [items, search, onlyLowStock, showCategorySplit, itemCategoryTab]);

  const tableColumnCount =
    6 +
    (canViewPrices ? 1 : 0) +
    (canViewInventoryValue ? 1 : 0) +
    (showCategorySplit ? 1 : 0) +
    (showActionsColumn ? 1 : 0);

  function getPdfDate() {
    return new Intl.DateTimeFormat("it-IT", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(new Date());
  }

  function safeFileName(value: string) {
    return value
      .trim()
      .replace(/[\\/:*?"<>|]/g, "-")
      .replace(/\s+/g, "_");
  }

  function formatPdfEuro(value: number) {
    return (
      new Intl.NumberFormat("it-IT", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(Number(value || 0)) + " EUR"
    );
  }

  function drawPdfHeader(
    doc: jsPDF,
    title: string,
    subtitle: string
  ) {
    drawCompanyLogoTopRight(doc, companyLogo);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(18);

    doc.text(title, 14, 16);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);

    doc.text(subtitle, 14, 23);
    doc.text(`Data: ${getPdfDate()}`, 14, 28);

    doc.setDrawColor(180);
    doc.line(14, 32, 283, 32);
  }

  /*
    ORDINAMENTO NATURALE.

    Serve per evitare ordinamenti tipo:

    1
    10
    100
    2
    20

    e ottenere invece:

    1
    2
    10
    20
    100
  */
  const naturalCollator = new Intl.Collator("it", {
    numeric: true,
    sensitivity: "base",
  });

  function compareSupplierCode(a: Item, b: Item) {
    const codeA = (a.supplier_code || "").trim();
    const codeB = (b.supplier_code || "").trim();

    /*
      Se manca il codice articolo,
      lo mettiamo alla fine.
    */
    if (!codeA && codeB) return 1;
    if (codeA && !codeB) return -1;

    const comparison = naturalCollator.compare(
      codeA,
      codeB
    );

    if (comparison !== 0) {
      return comparison;
    }

    return naturalCollator.compare(
      a.description || "",
      b.description || ""
    );
  }

  function getWarehouseSortedItems() {
    const sorted = [...items];

    if (warehouseSort === "supplier_code") {
      sorted.sort(compareSupplierCode);
    }

    if (warehouseSort === "description") {
      sorted.sort((a, b) => {
        const comparison = naturalCollator.compare(
          a.description || "",
          b.description || ""
        );

        if (comparison !== 0) {
          return comparison;
        }

        return compareSupplierCode(a, b);
      });
    }

    if (warehouseSort === "stock") {
      sorted.sort((a, b) => {
        const stockComparison =
          Number(a.stock || 0) - Number(b.stock || 0);

        if (stockComparison !== 0) {
          return stockComparison;
        }

        return compareSupplierCode(a, b);
      });
    }

    return sorted;
  }

  function getWarehouseSortLabel() {
    if (warehouseSort === "description") {
      return "Descrizione A-Z";
    }

    if (warehouseSort === "stock") {
      return "Giacenza crescente";
    }

    return "Codice articolo crescente";
  }

  function generateDetailedPdf() {
    if (
      !canViewPrices &&
      !canViewInventoryValue
    ) {
      alert(
        "Il tuo account non ha accesso ai dati economici."
      );
      return;
    }

    if (items.length === 0) {
      alert("Non ci sono articoli da stampare.");
      return;
    }

    const doc = new jsPDF({
      orientation: "landscape",
      unit: "mm",
      format: "a4",
    });

    const pageHeight = doc.internal.pageSize.getHeight();
    const marginLeft = 10;

    const columns = [
      { label: "Codice articolo", width: 30 },
      { label: "Codice scanner", width: 34 },
      { label: "Descrizione", width: 78 },

      ...(canViewPrices
        ? [{ label: "Prezzo", width: 27 }]
        : []),

      { label: "Giacenza", width: 23 },
      { label: "Scorta min.", width: 24 },
      { label: "In ordine", width: 23 },

      ...(canViewInventoryValue
        ? [{ label: "Valore", width: 31 }]
        : []),
    ];

    const totalTableWidth = columns.reduce(
      (sum, column) => sum + column.width,
      0
    );

    let y = 38;

    const reportSubtitle =
      canViewPrices &&
      canViewInventoryValue
        ? "Report dettagliato con prezzi e valori economici"
        : canViewPrices
          ? "Report dettagliato con prezzi"
          : "Report dettagliato con valori economici";

    function drawHeader() {
      drawPdfHeader(
        doc,
        `MAGAZZINO - ${supplierName.toUpperCase()}`,
        reportSubtitle
      );

      y = 38;

      doc.setFillColor(235, 235, 235);

      doc.rect(
        marginLeft,
        y,
        totalTableWidth,
        9,
        "F"
      );

      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);

      let x = marginLeft;

      columns.forEach((column) => {
        doc.text(
          column.label,
          x + 1.5,
          y + 5.7
        );

        x += column.width;
      });

      y += 9;
    }

    function newPage() {
      doc.addPage();
      drawHeader();
    }

    drawHeader();

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);

    items.forEach((item) => {
      const descriptionLines = doc.splitTextToSize(
        item.description || "-",
        columns[2].width - 3
      );

      const rowHeight = Math.max(
        8,
        descriptionLines.length * 4 + 3
      );

      if (y + rowHeight > pageHeight - 20) {
        newPage();
      }

      if (isLowStock(item)) {
        doc.setFillColor(255, 242, 242);

        doc.rect(
          marginLeft,
          y,
          totalTableWidth,
          rowHeight,
          "F"
        );
      }

      doc.setDrawColor(215);

      doc.line(
        marginLeft,
        y + rowHeight,
        marginLeft + totalTableWidth,
        y + rowHeight
      );

      const values: Array<string | string[]> = [
        item.supplier_code || "-",
        item.code || "-",
        descriptionLines,

        ...(canViewPrices
          ? [formatPdfEuro(item.price)]
          : []),

        String(item.stock),

        item.min_stock > 0
          ? String(item.min_stock)
          : "-",

        item.on_order > 0
          ? String(item.on_order)
          : "-",

        ...(canViewInventoryValue
          ? [
              formatPdfEuro(
                item.stock * item.price
              ),
            ]
          : []),
      ];

      let x = marginLeft;

      values.forEach((value, index) => {
        if (Array.isArray(value)) {
          doc.text(
            value,
            x + 1.5,
            y + 4.7
          );
        } else {
          doc.text(
            value,
            x + 1.5,
            y + 4.7
          );
        }

        x += columns[index].width;
      });

      y += rowHeight;
    });

    if (y + 30 > pageHeight - 10) {
      doc.addPage();

      drawPdfHeader(
        doc,
        `MAGAZZINO - ${supplierName.toUpperCase()}`,
        "Riepilogo"
      );

      y = 42;
    } else {
      y += 8;
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);

    doc.text(
      `Articoli totali: ${items.length}`,
      marginLeft,
      y
    );

    if (canViewInventoryValue) {
      y += 6;

      doc.text(
        `Valore totale magazzino: ${formatPdfEuro(
          totals.totalMagazzino
        )}`,
        marginLeft,
        y
      );

      y += 6;

      doc.text(
        `Valore totale merce in ordine: ${formatPdfEuro(
          totals.totalOrdine
        )}`,
        marginLeft,
        y
      );
    }

    addPageNumbers(doc);

    doc.save(
      `Magazzino_${safeFileName(
        supplierName
      )}_dettagliato.pdf`
    );
  }

  function generateWarehousePdf() {
    if (items.length === 0) {
      alert("Non ci sono articoli da stampare.");
      return;
    }

    /*
      Qui applichiamo l'ordinamento scelto
      dall'utente prima di creare il PDF.
    */
    const warehouseItems =
      getWarehouseSortedItems();

    const doc = new jsPDF({
      orientation: "landscape",
      unit: "mm",
      format: "a4",
    });

    const pageHeight =
      doc.internal.pageSize.getHeight();

    const marginLeft = 14;

    const columns = [
      { label: "Codice articolo", width: 38 },
      { label: "Codice scanner", width: 44 },
      { label: "Descrizione", width: 98 },
      { label: "U.M.", width: 14 },
      { label: "Giacenza", width: 28 },
      { label: "Scorta min.", width: 30 },
      { label: "In ordine", width: 29 },
    ];

    const totalTableWidth = columns.reduce(
      (sum, column) => sum + column.width,
      0
    );

    let y = 38;

    function drawHeader() {
      drawPdfHeader(
        doc,
        `MAGAZZINO - ${supplierName.toUpperCase()}`,
        `Lista operativa magazziniere - Ordine: ${getWarehouseSortLabel()}`
      );

      y = 38;

      doc.setFillColor(235, 235, 235);

      doc.rect(
        marginLeft,
        y,
        totalTableWidth,
        10,
        "F"
      );

      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);

      let x = marginLeft;

      columns.forEach((column) => {
        doc.text(
          column.label,
          x + 2,
          y + 6.3
        );

        x += column.width;
      });

      y += 10;
    }

    function newPage() {
      doc.addPage();
      drawHeader();
    }

    drawHeader();

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);

    warehouseItems.forEach((item) => {
      const descriptionLines =
        doc.splitTextToSize(
          item.description || "-",
          columns[2].width - 4
        );

      const rowHeight = Math.max(
        9,
        descriptionLines.length * 4.3 + 3
      );

      if (
        y + rowHeight >
        pageHeight - 18
      ) {
        newPage();
      }

      if (isLowStock(item)) {
        doc.setFillColor(255, 242, 242);

        doc.rect(
          marginLeft,
          y,
          totalTableWidth,
          rowHeight,
          "F"
        );
      }

      doc.setDrawColor(215);

      doc.line(
        marginLeft,
        y + rowHeight,
        marginLeft + totalTableWidth,
        y + rowHeight
      );

      const values: Array<
        string | string[]
      > = [
        item.supplier_code || "-",
        item.code || "-",
        descriptionLines,
        item.unit || "-",
        String(item.stock),
        item.min_stock > 0
          ? String(item.min_stock)
          : "-",
        item.on_order > 0
          ? String(item.on_order)
          : "-",
      ];

      let x = marginLeft;

      values.forEach((value, index) => {
        if (Array.isArray(value)) {
          doc.text(
            value,
            x + 2,
            y + 5.2
          );
        } else {
          doc.text(
            value,
            x + 2,
            y + 5.2
          );
        }

        x += columns[index].width;
      });

      y += rowHeight;
    });

    if (
      y + 15 >
      pageHeight - 10
    ) {
      doc.addPage();

      drawPdfHeader(
        doc,
        `MAGAZZINO - ${supplierName.toUpperCase()}`,
        "Riepilogo"
      );

      y = 42;
    } else {
      y += 8;
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);

    doc.text(
      `Articoli totali: ${warehouseItems.length}`,
      marginLeft,
      y
    );

    addPageNumbers(doc);

    let sortFileName = "codice";

    if (warehouseSort === "description") {
      sortFileName = "descrizione";
    }

    if (warehouseSort === "stock") {
      sortFileName = "giacenza";
    }

    doc.save(
      `Magazzino_${safeFileName(
        supplierName
      )}_magazziniere_${sortFileName}.pdf`
    );
  }

  /*
    PDF "SCORTE DA CONTROLLARE": stessa tabella del PDF magazziniere
    qui sopra (stesse colonne, stesso ordinamento scelto), ma solo gli
    articoli alla scorta minima o sotto - lo stesso filtro di "Solo
    scorte basse" in tabella, già pronto da stampare per fare
    l'ordine o il controllo fisico in magazzino.
  */
  function generateLowStockPdf() {
    const lowStockItems =
      getWarehouseSortedItems().filter(isLowStock);

    if (lowStockItems.length === 0) {
      alert(
        "Nessun articolo sotto scorta minima da stampare."
      );
      return;
    }

    const doc = new jsPDF({
      orientation: "landscape",
      unit: "mm",
      format: "a4",
    });

    const pageHeight =
      doc.internal.pageSize.getHeight();

    const marginLeft = 14;

    const columns = [
      { label: "Codice articolo", width: 38 },
      { label: "Codice scanner", width: 44 },
      { label: "Descrizione", width: 98 },
      { label: "U.M.", width: 14 },
      { label: "Giacenza", width: 28 },
      { label: "Scorta min.", width: 30 },
      { label: "In ordine", width: 29 },
    ];

    const totalTableWidth = columns.reduce(
      (sum, column) => sum + column.width,
      0
    );

    let y = 38;

    function drawHeader() {
      drawPdfHeader(
        doc,
        `SCORTE DA CONTROLLARE - ${supplierName.toUpperCase()}`,
        `Articoli alla scorta minima o sotto - Ordine: ${getWarehouseSortLabel()}`
      );

      y = 38;

      doc.setFillColor(235, 235, 235);

      doc.rect(
        marginLeft,
        y,
        totalTableWidth,
        10,
        "F"
      );

      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);

      let x = marginLeft;

      columns.forEach((column) => {
        doc.text(
          column.label,
          x + 2,
          y + 6.3
        );

        x += column.width;
      });

      y += 10;
    }

    function newPage() {
      doc.addPage();
      drawHeader();
    }

    drawHeader();

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);

    lowStockItems.forEach((item) => {
      const descriptionLines =
        doc.splitTextToSize(
          item.description || "-",
          columns[2].width - 4
        );

      const rowHeight = Math.max(
        9,
        descriptionLines.length * 4.3 + 3
      );

      if (
        y + rowHeight >
        pageHeight - 18
      ) {
        newPage();
      }

      doc.setFillColor(255, 242, 242);

      doc.rect(
        marginLeft,
        y,
        totalTableWidth,
        rowHeight,
        "F"
      );

      doc.setDrawColor(215);

      doc.line(
        marginLeft,
        y + rowHeight,
        marginLeft + totalTableWidth,
        y + rowHeight
      );

      const values: Array<
        string | string[]
      > = [
        item.supplier_code || "-",
        item.code || "-",
        descriptionLines,
        item.unit || "-",
        String(item.stock),
        item.min_stock > 0
          ? String(item.min_stock)
          : "-",
        item.on_order > 0
          ? String(item.on_order)
          : "-",
      ];

      let x = marginLeft;

      values.forEach((value, index) => {
        if (Array.isArray(value)) {
          doc.text(
            value,
            x + 2,
            y + 5.2
          );
        } else {
          doc.text(
            value,
            x + 2,
            y + 5.2
          );
        }

        x += columns[index].width;
      });

      y += rowHeight;
    });

    if (
      y + 15 >
      pageHeight - 10
    ) {
      doc.addPage();

      drawPdfHeader(
        doc,
        `SCORTE DA CONTROLLARE - ${supplierName.toUpperCase()}`,
        "Riepilogo"
      );

      y = 42;
    } else {
      y += 8;
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);

    doc.text(
      `Articoli da controllare: ${lowStockItems.length}`,
      marginLeft,
      y
    );

    addPageNumbers(doc);

    doc.save(
      `Magazzino_${safeFileName(
        supplierName
      )}_scorte_da_controllare.pdf`
    );
  }

  function addPageNumbers(doc: jsPDF) {
    const pages = doc.getNumberOfPages();

    for (let i = 1; i <= pages; i++) {
      doc.setPage(i);

      const pageWidth =
        doc.internal.pageSize.getWidth();

      const pageHeight =
        doc.internal.pageSize.getHeight();

      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);

      doc.text(
        `Pagina ${i} di ${pages}`,
        pageWidth - 14,
        pageHeight - 7,
        {
          align: "right",
        }
      );
    }
  }

  return (
    <div
      style={{
        width: "100%",
        maxWidth: 1500,
        margin: "0 auto",
      }}
    >
      {/* INTESTAZIONE */}

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 20,
          flexWrap: "wrap",
          marginBottom: 26,
        }}
      >
        <div>
          <div
            style={{
              fontSize: 13,
              opacity: 0.55,
              marginBottom: 4,
              textTransform: "uppercase",
              letterSpacing: 1.2,
              fontWeight: 700,
            }}
          >
            Magazzino fornitore
          </div>

          <h1
            style={{
              margin: 0,
              fontSize: 34,
              fontWeight: 800,
              letterSpacing: "-0.5px",
            }}
          >
            {supplierName}
          </h1>

          <div
            style={{
              marginTop: 6,
              opacity: 0.6,
              fontSize: 14,
            }}
          >
            {totals.totalItems} articoli presenti
            {leadTimeStats && (
              <>
                {" "}
                · consegna media {leadTimeStats.avgDays.toFixed(1)} giorni
                {" "}
                (su {leadTimeStats.count}{" "}
                {leadTimeStats.count === 1 ? "ordine" : "ordini"})
              </>
            )}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            gap: 10,
            flexWrap: "wrap",
            alignItems: "center",
          }}
        >
          <Link
            href="/suppliers"
            style={secondaryButton}
          >
            ← Fornitori
          </Link>

          {/* ORDINAMENTO PDF MAGAZZINIERE */}

          <select
            value={warehouseSort}
            onChange={(e) =>
              setWarehouseSort(
                e.target.value as WarehouseSort
              )
            }
            disabled={loading}
            title="Scegli come ordinare il PDF magazziniere"
            style={{
              padding: "11px 12px",
              borderRadius: 8,
              border:
                "1px solid var(--border-color)",
              background:
                "var(--input-bg)",
              color:
                "var(--foreground)",
              fontWeight: 700,
              cursor: loading
                ? "not-allowed"
                : "pointer",
              outline: "none",
            }}
          >
            <option value="supplier_code">
              Codice articolo crescente
            </option>

            <option value="description">
              Descrizione A → Z
            </option>

            <option value="stock">
              Giacenza crescente
            </option>
          </select>

          <button
            type="button"
            onClick={generateWarehousePdf}
            disabled={loading}
            style={{
              ...warehousePdfButton,
              opacity: loading ? 0.5 : 1,
              cursor: loading
                ? "not-allowed"
                : "pointer",
            }}
          >
            PDF magazziniere
          </button>

          {(canViewPrices ||
            canViewInventoryValue) && (
            <button
              type="button"
              onClick={generateDetailedPdf}
              disabled={loading}
              style={{
                ...detailedPdfButton,
                opacity: loading ? 0.5 : 1,
                cursor: loading
                  ? "not-allowed"
                  : "pointer",
              }}
            >
              PDF dettagliato
            </button>
          )}

          <button
            type="button"
            onClick={generateLowStockPdf}
            disabled={loading}
            title="Stampa solo gli articoli alla scorta minima o sotto"
            style={{
              ...lowStockPdfButton,
              opacity: loading ? 0.5 : 1,
              cursor: loading
                ? "not-allowed"
                : "pointer",
            }}
          >
            PDF scorte da controllare
          </button>

          <Link
            href={`/suppliers/${supplierId}/new-item`}
            style={primaryButton}
          >
            + Nuovo articolo
          </Link>
        </div>
      </div>

      {intentDeclarationEnabled && (
        <section
          style={{
            marginBottom: 20,
            padding: "18px 20px",
            border: "1px solid var(--border-color)",
            borderRadius: 12,
            background: "var(--card)",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: 16,
              flexWrap: "wrap",
            }}
          >
            <div>
              <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 6 }}>
                Plafond — dichiarazione d&apos;intento
              </div>

              {plafondLoading && (
                <div style={{ fontSize: 13, opacity: 0.6 }}>
                  Calcolo in corso...
                </div>
              )}

              {!plafondLoading &&
                plafondStatus &&
                !plafondStatus.hasActiveDeclaration && (
                  <div style={{ fontSize: 13, color: "#ef4444" }}>
                    Nessuna dichiarazione d&apos;intento attiva oggi per
                    questo fornitore.
                  </div>
                )}

              {!plafondLoading &&
                plafondStatus &&
                plafondStatus.hasActiveDeclaration && (
                  <div>
                    <div
                      style={{
                        fontSize: 28,
                        fontWeight: 850,
                        letterSpacing: "-0.5px",
                        color:
                          plafondStatus.available < 0
                            ? "#ef4444"
                            : "var(--foreground)",
                      }}
                    >
                      {formatEuro(plafondStatus.available)} disponibile
                    </div>

                    <div style={{ marginTop: 4, fontSize: 13, opacity: 0.7 }}>
                      Plafond {formatEuro(plafondStatus.ceiling)} · ordinato{" "}
                      {formatEuro(plafondStatus.used)}
                      {plafondStatus.periodStart && (
                        <>
                          {" "}
                          · dal {formatDateIt(plafondStatus.periodStart)}
                          {plafondStatus.periodEnd
                            ? ` al ${formatDateIt(plafondStatus.periodEnd)}`
                            : " (senza scadenza)"}
                        </>
                      )}
                    </div>

                    {plafondStatus.available < 0 && (
                      <div
                        style={{
                          marginTop: 6,
                          fontSize: 13,
                          color: "#ef4444",
                          fontWeight: 700,
                        }}
                      >
                        Plafond già sforato di{" "}
                        {formatEuro(Math.abs(plafondStatus.available))}.
                      </div>
                    )}
                  </div>
                )}
            </div>

            <button
              type="button"
              onClick={() => setShowAddDeclaration((prev) => !prev)}
              style={secondaryButton}
            >
              {showAddDeclaration ? "Chiudi" : "+ Nuova dichiarazione"}
            </button>
          </div>

          {showAddDeclaration && (
            <div
              style={{
                marginTop: 16,
                padding: 14,
                borderRadius: 10,
                background: "var(--input-bg)",
                display: "flex",
                flexWrap: "wrap",
                gap: 10,
                alignItems: "flex-end",
              }}
            >
              <div>
                <div style={{ fontSize: 11, opacity: 0.6, marginBottom: 4 }}>
                  Numero dichiarazione
                </div>
                <input
                  value={declarationDraft.declaration_number}
                  onChange={(e) =>
                    setDeclarationDraft((prev) => ({
                      ...prev,
                      declaration_number: e.target.value,
                    }))
                  }
                  style={plafondInputStyle}
                />
              </div>

              <div>
                <div style={{ fontSize: 11, opacity: 0.6, marginBottom: 4 }}>
                  Valida dal
                </div>
                <input
                  type="date"
                  value={declarationDraft.valid_from}
                  onChange={(e) =>
                    setDeclarationDraft((prev) => ({
                      ...prev,
                      valid_from: e.target.value,
                    }))
                  }
                  style={plafondInputStyle}
                />
              </div>

              <div>
                <div style={{ fontSize: 11, opacity: 0.6, marginBottom: 4 }}>
                  Valida al (opzionale)
                </div>
                <input
                  type="date"
                  value={declarationDraft.valid_to}
                  onChange={(e) =>
                    setDeclarationDraft((prev) => ({
                      ...prev,
                      valid_to: e.target.value,
                    }))
                  }
                  style={plafondInputStyle}
                />
              </div>

              <div>
                <div style={{ fontSize: 11, opacity: 0.6, marginBottom: 4 }}>
                  Importo plafond €
                </div>
                <input
                  type="number"
                  value={declarationDraft.plafond_amount}
                  onChange={(e) =>
                    setDeclarationDraft((prev) => ({
                      ...prev,
                      plafond_amount: e.target.value,
                    }))
                  }
                  style={{ ...plafondInputStyle, width: 120 }}
                />
              </div>

              <div style={{ flex: 1, minWidth: 160 }}>
                <div style={{ fontSize: 11, opacity: 0.6, marginBottom: 4 }}>
                  Nota (opzionale)
                </div>
                <input
                  value={declarationDraft.note}
                  onChange={(e) =>
                    setDeclarationDraft((prev) => ({
                      ...prev,
                      note: e.target.value,
                    }))
                  }
                  style={{ ...plafondInputStyle, width: "100%" }}
                />
              </div>

              <button
                type="button"
                onClick={addDeclaration}
                disabled={declarationSaving}
                style={{
                  ...primaryButton,
                  opacity: declarationSaving ? 0.6 : 1,
                  cursor: declarationSaving ? "default" : "pointer",
                  border: "none",
                }}
              >
                {declarationSaving ? "Salvo..." : "Salva"}
              </button>

              {declarationMessage && (
                <div
                  style={{
                    width: "100%",
                    fontSize: 13,
                    color: "#ef4444",
                  }}
                >
                  {declarationMessage}
                </div>
              )}
            </div>
          )}

          {intentDeclarations.length > 0 && (
            <div style={{ marginTop: 16 }}>
              {intentDeclarations.map((declaration) => (
                <div
                  key={declaration.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                    padding: "8px 0",
                    borderTop: "1px solid var(--border-color)",
                    fontSize: 13,
                  }}
                >
                  <div>
                    <strong>{declaration.declaration_number}</strong>{" "}
                    <span style={{ opacity: 0.6 }}>
                      · dal {formatDateIt(declaration.valid_from)}
                      {declaration.valid_to
                        ? ` al ${formatDateIt(declaration.valid_to)}`
                        : " (senza scadenza)"}{" "}
                      · {formatEuro(declaration.plafond_amount)}
                      {declaration.note ? ` · ${declaration.note}` : ""}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => deleteDeclaration(declaration.id)}
                    style={{
                      border: "none",
                      background: "none",
                      color: "#ef4444",
                      cursor: "pointer",
                      fontSize: 13,
                      fontWeight: 700,
                    }}
                  >
                    Elimina
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <section
        style={{
          marginBottom: 20,
          padding: "18px 20px",
          border: "1px solid var(--border-color)",
          borderRadius: 12,
          background: "var(--card)",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 16,
            flexWrap: "wrap",
          }}
        >
          <div style={{ fontSize: 15, fontWeight: 800 }}>DDT</div>

          <button
            type="button"
            onClick={openAddShipment}
            style={secondaryButton}
          >
            {showAddShipment ? "Chiudi" : "+ Aggiungi DDT"}
          </button>
        </div>

        {showAddShipment && (
          <div
            style={{
              marginTop: 16,
              padding: 14,
              borderRadius: 10,
              background: "var(--input-bg)",
            }}
          >
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 10,
                alignItems: "flex-end",
              }}
            >
              <div>
                <div style={{ fontSize: 11, opacity: 0.6, marginBottom: 4 }}>
                  Numero DDT
                </div>
                <input
                  value={shipmentDraft.ddt_number}
                  onChange={(e) =>
                    setShipmentDraft((prev) => ({
                      ...prev,
                      ddt_number: e.target.value,
                    }))
                  }
                  style={plafondInputStyle}
                />
              </div>

              <div>
                <div style={{ fontSize: 11, opacity: 0.6, marginBottom: 4 }}>
                  Data DDT
                </div>
                <input
                  type="date"
                  value={shipmentDraft.ddt_date}
                  onChange={(e) =>
                    setShipmentDraft((prev) => ({
                      ...prev,
                      ddt_date: e.target.value,
                    }))
                  }
                  style={plafondInputStyle}
                />
              </div>

              <div>
                <div style={{ fontSize: 11, opacity: 0.6, marginBottom: 4 }}>
                  Codice archivio
                </div>
                <input
                  value={shipmentDraft.archive_code}
                  onChange={(e) =>
                    setShipmentDraft((prev) => ({
                      ...prev,
                      archive_code: e.target.value,
                    }))
                  }
                  style={plafondInputStyle}
                />
              </div>

              <div style={{ flex: 1, minWidth: 160 }}>
                <div style={{ fontSize: 11, opacity: 0.6, marginBottom: 4 }}>
                  Nota (opzionale)
                </div>
                <input
                  value={shipmentDraft.note}
                  onChange={(e) =>
                    setShipmentDraft((prev) => ({
                      ...prev,
                      note: e.target.value,
                    }))
                  }
                  style={{ ...plafondInputStyle, width: "100%" }}
                />
              </div>
            </div>

            <div style={{ marginTop: 14 }}>
              <div style={{ fontSize: 11, opacity: 0.6, marginBottom: 6 }}>
                Scegli l&apos;ordine da aggiungere al DDT
              </div>

              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) {
                    addOrderToShipmentDraft(e.target.value);
                  }
                }}
                style={{ ...plafondInputStyle, width: 240 }}
              >
                <option value="">-- Seleziona ordine --</option>
                {supplierOrderOptions
                  .filter(
                    (order) => !shipmentAddedOrderIds.includes(order.order_id)
                  )
                  .map((order) => (
                    <option key={order.order_id} value={order.order_id}>
                      Ordine N. {order.order_number || "-"}
                    </option>
                  ))}
              </select>

              {shipmentAddedOrderIds.length === 0 && (
                <div style={{ marginTop: 10, fontSize: 13, opacity: 0.6 }}>
                  {supplierOrderOptions.length === 0
                    ? "Nessun ordine trovato per questo fornitore."
                    : "Scegli un ordine dal menu qui sopra per vedere i suoi articoli."}
                </div>
              )}

              {shipmentAddedOrderIds.map((orderId) => {
                const orderOption = supplierOrderOptions.find(
                  (option) => option.order_id === orderId
                );
                const orderNumber = orderOption?.order_number || null;
                const orderItems = orderItemsCache[orderId] || [];

                return (
                  <div
                    key={orderId}
                    style={{
                      marginTop: 12,
                      padding: 10,
                      borderRadius: 8,
                      border: "1px solid var(--border-color)",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                      }}
                    >
                      <div style={{ fontSize: 13, fontWeight: 800 }}>
                        Ordine N. {orderNumber || "-"}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          removeOrderFromShipmentDraft(orderId)
                        }
                        style={{
                          border: "none",
                          background: "none",
                          color: "#ef4444",
                          cursor: "pointer",
                          fontSize: 12,
                          fontWeight: 700,
                        }}
                      >
                        Rimuovi
                      </button>
                    </div>

                    <div style={{ marginTop: 8 }}>
                      {orderItems.length === 0 && (
                        <div style={{ fontSize: 13, opacity: 0.6 }}>
                          Nessun articolo in questo ordine.
                        </div>
                      )}

                      {orderItems.map((item) => (
                        <div
                          key={item.id}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            fontSize: 13,
                            padding: "4px 0",
                          }}
                        >
                          <div style={{ flex: 1 }}>
                            {item.supplier_code || item.code} ·{" "}
                            {item.description} · ricevuti {item.received_qty}/
                            {item.qty}
                          </div>

                          <input
                            type="number"
                            min="0"
                            value={shipmentItemQty[item.id] ?? ""}
                            onChange={(e) =>
                              setShipmentItemQty((prev) => ({
                                ...prev,
                                [item.id]: e.target.value,
                              }))
                            }
                            placeholder="0"
                            style={{ ...plafondInputStyle, width: 80 }}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            <div style={{ marginTop: 14 }}>
              <div style={{ fontSize: 11, opacity: 0.6, marginBottom: 6 }}>
                PDF scansione DDT originale (opzionale)
              </div>
              <input
                type="file"
                accept="application/pdf"
                onChange={(e) =>
                  setShipmentPdfFile(e.target.files?.[0] || null)
                }
                style={{ fontSize: 13 }}
              />
            </div>

            <div style={{ marginTop: 14 }}>
              <button
                type="button"
                onClick={addShipment}
                disabled={shipmentSaving}
                style={{
                  ...primaryButton,
                  opacity: shipmentSaving ? 0.6 : 1,
                  cursor: shipmentSaving ? "default" : "pointer",
                  border: "none",
                }}
              >
                {shipmentSaving ? "Salvo..." : "Salva"}
              </button>

              {shipmentMessage && (
                <div
                  style={{ marginTop: 8, fontSize: 13, color: "#ef4444" }}
                >
                  {shipmentMessage}
                </div>
              )}
            </div>
          </div>
        )}

        {!shipmentsLoading && shipments.length === 0 && (
          <div style={{ marginTop: 14, fontSize: 13, opacity: 0.6 }}>
            Nessun DDT registrato per questo fornitore.
          </div>
        )}

        {shipments.length > 0 && (
          <div style={{ marginTop: 16 }}>
            {shipments.map((shipment) => (
              <div
                key={shipment.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: 10,
                  padding: "8px 0",
                  borderTop: "1px solid var(--border-color)",
                  fontSize: 13,
                }}
              >
                <div>
                  <strong>DDT {shipment.ddt_number}</strong>{" "}
                  <span style={{ opacity: 0.6 }}>
                    · {formatDateIt(shipment.ddt_date)}
                    {shipment.archive_code
                      ? ` · archivio ${shipment.archive_code}`
                      : ""}
                    {shipment.note ? ` · ${shipment.note}` : ""}
                  </span>

                  {shipment.items.length > 0 && (
                    <div style={{ marginTop: 4, opacity: 0.6 }}>
                      Articoli:{" "}
                      {shipment.items
                        .map(
                          (item) =>
                            `${item.supplier_code || item.code}${
                              item.order_number
                                ? ` (ordine ${item.order_number})`
                                : ""
                            } · ${item.qty_arrived}`
                        )
                        .join(", ")}
                    </div>
                  )}

                  <div style={{ marginTop: 6 }}>
                    {shipment.scan_pdf_url ? (
                      <a
                        href={shipment.scan_pdf_url}
                        target="_blank"
                        rel="noreferrer"
                        style={{ color: "inherit", fontWeight: 700 }}
                      >
                        📄 Vedi PDF scansione
                      </a>
                    ) : (
                      <label style={{ cursor: "pointer", opacity: 0.75 }}>
                        {shipmentUploadingId === shipment.id
                          ? "Carico..."
                          : "+ Aggiungi PDF scansione"}
                        <input
                          type="file"
                          accept="application/pdf"
                          style={{ display: "none" }}
                          disabled={shipmentUploadingId === shipment.id}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) addPdfToShipment(shipment.id, file);
                            e.target.value = "";
                          }}
                        />
                      </label>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => deleteShipment(shipment.id)}
                  style={{
                    border: "none",
                    background: "none",
                    color: "#ef4444",
                    cursor: "pointer",
                    fontSize: 13,
                    fontWeight: 700,
                  }}
                >
                  Elimina
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section
        style={{
          marginBottom: 20,
          padding: "18px 20px",
          border: "1px solid var(--border-color)",
          borderRadius: 12,
          background: "var(--card)",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 16,
            flexWrap: "wrap",
          }}
        >
          <div style={{ fontSize: 15, fontWeight: 800 }}>Fatture</div>

          <button
            type="button"
            onClick={openAddInvoice}
            style={secondaryButton}
          >
            {showAddInvoice ? "Chiudi" : "+ Registra fattura"}
          </button>
        </div>

        {showAddInvoice && (
          <div
            style={{
              marginTop: 16,
              padding: 14,
              borderRadius: 10,
              background: "var(--input-bg)",
            }}
          >
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 10,
                alignItems: "flex-end",
              }}
            >
              <div>
                <div style={{ fontSize: 11, opacity: 0.6, marginBottom: 4 }}>
                  Numero fattura
                </div>
                <input
                  value={invoiceDraft.invoice_number}
                  onChange={(e) =>
                    setInvoiceDraft((prev) => ({
                      ...prev,
                      invoice_number: e.target.value,
                    }))
                  }
                  style={plafondInputStyle}
                />
              </div>

              <div>
                <div style={{ fontSize: 11, opacity: 0.6, marginBottom: 4 }}>
                  Data fattura
                </div>
                <input
                  type="date"
                  value={invoiceDraft.invoice_date}
                  onChange={(e) =>
                    setInvoiceDraft((prev) => ({
                      ...prev,
                      invoice_date: e.target.value,
                    }))
                  }
                  style={plafondInputStyle}
                />
              </div>

              <div>
                <div style={{ fontSize: 11, opacity: 0.6, marginBottom: 4 }}>
                  Codice archivio
                </div>
                <input
                  value={invoiceDraft.archive_code}
                  onChange={(e) =>
                    setInvoiceDraft((prev) => ({
                      ...prev,
                      archive_code: e.target.value,
                    }))
                  }
                  style={plafondInputStyle}
                />
              </div>

              {canViewPrices && (
                <div>
                  <div
                    style={{ fontSize: 11, opacity: 0.6, marginBottom: 4 }}
                  >
                    Importo € (opzionale)
                  </div>
                  <input
                    type="number"
                    value={invoiceDraft.amount}
                    onChange={(e) =>
                      setInvoiceDraft((prev) => ({
                        ...prev,
                        amount: e.target.value,
                      }))
                    }
                    style={{ ...plafondInputStyle, width: 120 }}
                  />
                </div>
              )}

              <div style={{ flex: 1, minWidth: 160 }}>
                <div style={{ fontSize: 11, opacity: 0.6, marginBottom: 4 }}>
                  Nota (opzionale)
                </div>
                <input
                  value={invoiceDraft.note}
                  onChange={(e) =>
                    setInvoiceDraft((prev) => ({
                      ...prev,
                      note: e.target.value,
                    }))
                  }
                  style={{ ...plafondInputStyle, width: "100%" }}
                />
              </div>
            </div>

            {shipments.length > 0 && (
              <div style={{ marginTop: 14 }}>
                <div style={{ fontSize: 11, opacity: 0.6, marginBottom: 6 }}>
                  Carica da un DDT (opzionale)
                </div>

                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) {
                      loadInvoiceFromShipment(e.target.value);
                    }
                  }}
                  style={{ ...plafondInputStyle, width: 240 }}
                >
                  <option value="">-- Seleziona DDT --</option>
                  {shipments.map((shipment) => (
                    <option key={shipment.id} value={shipment.id}>
                      DDT {shipment.ddt_number} ·{" "}
                      {formatDateIt(shipment.ddt_date)}
                    </option>
                  ))}
                </select>

                {invoiceMessage && (
                  <div
                    style={{ marginTop: 8, fontSize: 13, color: "#ef4444" }}
                  >
                    {invoiceMessage}
                  </div>
                )}
              </div>
            )}

            <div style={{ marginTop: 14 }}>
              <div style={{ fontSize: 11, opacity: 0.6, marginBottom: 6 }}>
                Scegli l&apos;ordine da aggiungere alla fattura
              </div>

              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) {
                    addOrderToInvoiceDraft(e.target.value);
                  }
                }}
                style={{ ...plafondInputStyle, width: 240 }}
              >
                <option value="">-- Seleziona ordine --</option>
                {supplierOrderOptions
                  .filter((order) => !addedOrderIds.includes(order.order_id))
                  .map((order) => (
                    <option key={order.order_id} value={order.order_id}>
                      Ordine N. {order.order_number || "-"}
                    </option>
                  ))}
              </select>

              {addedOrderIds.length === 0 && (
                <div style={{ marginTop: 10, fontSize: 13, opacity: 0.6 }}>
                  {supplierOrderOptions.length === 0
                    ? "Nessun ordine trovato per questo fornitore."
                    : "Scegli un ordine dal menu qui sopra per vedere e spuntare i suoi articoli."}
                </div>
              )}

              {addedOrderIds.map((orderId) => {
                const orderOption = supplierOrderOptions.find(
                  (option) => option.order_id === orderId
                );
                const orderNumber = orderOption?.order_number || null;
                const orderItems = orderItemsCache[orderId] || [];

                return (
                  <div
                    key={orderId}
                    style={{
                      marginTop: 12,
                      padding: 10,
                      borderRadius: 8,
                      border: "1px solid var(--border-color)",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                      }}
                    >
                      <div style={{ fontSize: 13, fontWeight: 800 }}>
                        Ordine N. {orderNumber || "-"}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          removeOrderFromInvoiceDraft(orderId)
                        }
                        style={{
                          border: "none",
                          background: "none",
                          color: "#ef4444",
                          cursor: "pointer",
                          fontSize: 12,
                          fontWeight: 700,
                        }}
                      >
                        Rimuovi
                      </button>
                    </div>

                    <div style={{ marginTop: 8 }}>
                      {orderItems.length === 0 && (
                        <div style={{ fontSize: 13, opacity: 0.6 }}>
                          Nessun articolo in questo ordine.
                        </div>
                      )}

                      {orderItems.map((item) => (
                        <div
                          key={item.id}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            fontSize: 13,
                            padding: "4px 0",
                          }}
                        >
                          <div style={{ flex: 1 }}>
                            {item.supplier_code || item.code} ·{" "}
                            {item.description} · ricevuti {item.received_qty}/
                            {item.qty}
                            {item.qty_invoiced > 0
                              ? ` · già fatturati ${item.qty_invoiced}/${item.qty}`
                              : ""}
                          </div>

                          <input
                            type="number"
                            min="0"
                            value={invoiceItemQty[item.id] ?? ""}
                            onChange={(e) =>
                              setInvoiceItemQty((prev) => ({
                                ...prev,
                                [item.id]: e.target.value,
                              }))
                            }
                            placeholder="0"
                            style={{ ...plafondInputStyle, width: 80 }}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            <div style={{ marginTop: 14 }}>
              <button
                type="button"
                onClick={addInvoice}
                disabled={invoiceSaving}
                style={{
                  ...primaryButton,
                  opacity: invoiceSaving ? 0.6 : 1,
                  cursor: invoiceSaving ? "default" : "pointer",
                  border: "none",
                }}
              >
                {invoiceSaving ? "Salvo..." : "Salva"}
              </button>

              {invoiceMessage && (
                <div
                  style={{ marginTop: 8, fontSize: 13, color: "#ef4444" }}
                >
                  {invoiceMessage}
                </div>
              )}
            </div>
          </div>
        )}

        {!invoicesLoading && invoices.length === 0 && (
          <div style={{ marginTop: 14, fontSize: 13, opacity: 0.6 }}>
            Nessuna fattura registrata per questo fornitore.
          </div>
        )}

        {invoices.length > 0 && (
          <div style={{ marginTop: 16 }}>
            {invoices.map((invoice) => (
              <div
                key={invoice.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: 10,
                  padding: "8px 0",
                  borderTop: "1px solid var(--border-color)",
                  fontSize: 13,
                }}
              >
                <div>
                  <strong>Fattura {invoice.invoice_number}</strong>{" "}
                  <span style={{ opacity: 0.6 }}>
                    · {formatDateIt(invoice.invoice_date)}
                    {invoice.archive_code
                      ? ` · archivio ${invoice.archive_code}`
                      : ""}
                    {canViewPrices && invoice.amount !== null
                      ? ` · ${formatEuro(invoice.amount)}`
                      : ""}
                    {invoice.note ? ` · ${invoice.note}` : ""}
                  </span>

                  {invoice.items.length > 0 && (
                    <div style={{ marginTop: 4, opacity: 0.6 }}>
                      Articoli:{" "}
                      {invoice.items
                        .map(
                          (item) =>
                            `${item.supplier_code || item.code}${
                              item.order_number
                                ? ` (ordine ${item.order_number})`
                                : ""
                            }`
                        )
                        .join(", ")}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => deleteInvoice(invoice.id)}
                  style={{
                    border: "none",
                    background: "none",
                    color: "#ef4444",
                    cursor: "pointer",
                    fontSize: 13,
                    fontWeight: 700,
                  }}
                >
                  Elimina
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {upholsteryEnabled && (
        <section
          style={{
            marginBottom: 20,
            padding: "18px 20px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 18,
            flexWrap: "wrap",
            border:
              "1px solid rgba(37,99,235,0.28)",
            borderRadius: 14,
            background:
              "linear-gradient(135deg, rgba(37,99,235,0.10), rgba(59,130,246,0.035))",
            boxShadow:
              "0 10px 28px rgba(37,99,235,0.07)",
          }}
        >
          <div
            style={{
              minWidth: 0,
            }}
          >
            <div
              style={{
                marginBottom: 5,
                color: "#2563eb",
                fontSize: 11,
                fontWeight: 900,
                letterSpacing: 1.1,
                textTransform: "uppercase",
              }}
            >
              Fornitore tappezzerie
            </div>

            <div
              style={{
                fontSize: 20,
                fontWeight: 900,
                lineHeight: 1.2,
              }}
            >
              Gestione Tappezzerie
            </div>

            <div
              style={{
                marginTop: 6,
                maxWidth: 720,
                color: "var(--muted-foreground, #64748b)",
                fontSize: 13,
                lineHeight: 1.55,
              }}
            >
              Gestisci Matricola Kit, colori, dettagli e
              loghi, cuciture e trapuntature senza
              modificare il normale magazzino di{" "}
              {supplierName.toUpperCase()}.
            </div>
          </div>

          <Link
            href={`/suppliers/${supplierId}/upholstery`}
            style={{
              minHeight: 44,
              padding: "0 17px",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              border:
                "1px solid rgba(37,99,235,0.40)",
              borderRadius: 10,
              background: "#2563eb",
              color: "#ffffff",
              textDecoration: "none",
              fontSize: 13,
              fontWeight: 900,
              whiteSpace: "nowrap",
              boxShadow:
                "0 8px 18px rgba(37,99,235,0.20)",
            }}
          >
            Apri gestione tappezzerie →
          </Link>
        </section>
      )}

      {windshieldEnabled && (
        <section
          style={{
            marginBottom: 20,
            padding: "18px 20px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 18,
            flexWrap: "wrap",
            border:
              "1px solid rgba(37,99,235,0.28)",
            borderRadius: 14,
            background:
              "linear-gradient(135deg, rgba(37,99,235,0.10), rgba(59,130,246,0.035))",
            boxShadow:
              "0 10px 28px rgba(37,99,235,0.07)",
          }}
        >
          <div
            style={{
              minWidth: 0,
            }}
          >
            <div
              style={{
                marginBottom: 5,
                color: "#2563eb",
                fontSize: 11,
                fontWeight: 900,
                letterSpacing: 1.1,
                textTransform: "uppercase",
              }}
            >
              Fornitore parabrezza
            </div>

            <div
              style={{
                fontSize: 20,
                fontWeight: 900,
                lineHeight: 1.2,
              }}
            >
              Gestione Parabrezza
            </div>

            <div
              style={{
                marginTop: 6,
                maxWidth: 720,
                color: "var(--muted-foreground, #64748b)",
                fontSize: 13,
                lineHeight: 1.55,
              }}
            >
              Mappa i modelli battello agli articoli parabrezza,
              registra gli arrivi in giacenza e vedi lo stato di
              assegnazione per ogni battello.
            </div>
          </div>

          <Link
            href="/produzione/parabrezza"
            style={{
              minHeight: 44,
              padding: "0 17px",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              border:
                "1px solid rgba(37,99,235,0.40)",
              borderRadius: 10,
              background: "#2563eb",
              color: "#ffffff",
              textDecoration: "none",
              fontSize: 13,
              fontWeight: 900,
              whiteSpace: "nowrap",
              boxShadow:
                "0 8px 18px rgba(37,99,235,0.20)",
            }}
          >
            Apri gestione parabrezza →
          </Link>
        </section>
      )}

      {teakEnabled && (
        <section
          style={{
            marginBottom: 20,
            padding: "18px 20px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 18,
            flexWrap: "wrap",
            border:
              "1px solid rgba(37,99,235,0.28)",
            borderRadius: 14,
            background:
              "linear-gradient(135deg, rgba(37,99,235,0.10), rgba(59,130,246,0.035))",
            boxShadow:
              "0 10px 28px rgba(37,99,235,0.07)",
          }}
        >
          <div
            style={{
              minWidth: 0,
            }}
          >
            <div
              style={{
                marginBottom: 5,
                color: "#2563eb",
                fontSize: 11,
                fontWeight: 900,
                letterSpacing: 1.1,
                textTransform: "uppercase",
              }}
            >
              Fornitore teak
            </div>

            <div
              style={{
                fontSize: 20,
                fontWeight: 900,
                lineHeight: 1.2,
              }}
            >
              Gestione Teak
            </div>

            <div
              style={{
                marginTop: 6,
                maxWidth: 720,
                color: "var(--muted-foreground, #64748b)",
                fontSize: 13,
                lineHeight: 1.55,
              }}
            >
              Gestisci Matricola Kit, colori e copertura
              (parziale/completo) del teak di coperta senza
              modificare il normale magazzino.
            </div>
          </div>

          <Link
            href={`/suppliers/${supplierId}/teak`}
            style={{
              minHeight: 44,
              padding: "0 17px",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              border:
                "1px solid rgba(37,99,235,0.40)",
              borderRadius: 10,
              background: "#2563eb",
              color: "#ffffff",
              textDecoration: "none",
              fontSize: 13,
              fontWeight: 900,
              whiteSpace: "nowrap",
              boxShadow:
                "0 8px 18px rgba(37,99,235,0.20)",
            }}
          >
            Apri gestione teak →
          </Link>
        </section>
      )}

      {biminiEnabled && (
        <section
          style={{
            marginBottom: 20,
            padding: "18px 20px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 18,
            flexWrap: "wrap",
            border:
              "1px solid rgba(37,99,235,0.28)",
            borderRadius: 14,
            background:
              "linear-gradient(135deg, rgba(37,99,235,0.10), rgba(59,130,246,0.035))",
            boxShadow:
              "0 10px 28px rgba(37,99,235,0.07)",
          }}
        >
          <div
            style={{
              minWidth: 0,
            }}
          >
            <div
              style={{
                marginBottom: 5,
                color: "#2563eb",
                fontSize: 11,
                fontWeight: 900,
                letterSpacing: 1.1,
                textTransform: "uppercase",
              }}
            >
              Fornitore Bimini
            </div>

            <div
              style={{
                fontSize: 20,
                fontWeight: 900,
                lineHeight: 1.2,
              }}
            >
              Gestione Bimini
            </div>

            <div
              style={{
                marginTop: 6,
                maxWidth: 720,
                color: "var(--muted-foreground, #64748b)",
                fontSize: 13,
                lineHeight: 1.55,
              }}
            >
              Gestisci Matricola Kit e colore dei Bimini senza
              modificare il normale magazzino.
            </div>
          </div>

          <Link
            href={`/suppliers/${supplierId}/bimini`}
            style={{
              minHeight: 44,
              padding: "0 17px",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              border:
                "1px solid rgba(37,99,235,0.40)",
              borderRadius: 10,
              background: "#2563eb",
              color: "#ffffff",
              textDecoration: "none",
              fontSize: 13,
              fontWeight: 900,
              whiteSpace: "nowrap",
              boxShadow:
                "0 8px 18px rgba(37,99,235,0.20)",
            }}
          >
            Apri gestione Bimini →
          </Link>
        </section>
      )}

      {teliEnabled && (
        <section
          style={{
            marginBottom: 20,
            padding: "18px 20px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 18,
            flexWrap: "wrap",
            border:
              "1px solid rgba(37,99,235,0.28)",
            borderRadius: 14,
            background:
              "linear-gradient(135deg, rgba(37,99,235,0.10), rgba(59,130,246,0.035))",
            boxShadow:
              "0 10px 28px rgba(37,99,235,0.07)",
          }}
        >
          <div
            style={{
              minWidth: 0,
            }}
          >
            <div
              style={{
                marginBottom: 5,
                color: "#2563eb",
                fontSize: 11,
                fontWeight: 900,
                letterSpacing: 1.1,
                textTransform: "uppercase",
              }}
            >
              Fornitore Teli
            </div>

            <div
              style={{
                fontSize: 20,
                fontWeight: 900,
                lineHeight: 1.2,
              }}
            >
              Gestione Teli
            </div>

            <div
              style={{
                marginTop: 6,
                maxWidth: 720,
                color: "var(--muted-foreground, #64748b)",
                fontSize: 13,
                lineHeight: 1.55,
              }}
            >
              Copriconsolle, Copriseduta e Copribattello:
              Matricola Kit e colore, senza modificare il normale
              magazzino.
            </div>
          </div>

          <Link
            href={`/suppliers/${supplierId}/teli`}
            style={{
              minHeight: 44,
              padding: "0 17px",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              border:
                "1px solid rgba(37,99,235,0.40)",
              borderRadius: 10,
              background: "#2563eb",
              color: "#ffffff",
              textDecoration: "none",
              fontSize: 13,
              fontWeight: 900,
              whiteSpace: "nowrap",
              boxShadow:
                "0 8px 18px rgba(37,99,235,0.20)",
            }}
          >
            Apri gestione Teli →
          </Link>
        </section>
      )}

      {/* RIQUADRI RIEPILOGO */}

      <div
        style={{
          display: "grid",
          gridTemplateColumns:
            "repeat(auto-fit, minmax(220px, 1fr))",
          gap: 14,
          marginBottom: 24,
        }}
      >
        {canViewInventoryValue && (
          <>
            <SummaryCard
              title="Valore magazzino"
              value={formatEuro(totals.totalMagazzino)}
              subtitle="Valore della giacenza attuale"
            />

            <SummaryCard
              title="Valore in ordine"
              value={formatEuro(totals.totalOrdine)}
              subtitle="Merce attualmente in ordine"
            />
          </>
        )}

        <SummaryCard
          title="Scorte da controllare"
          value={String(totals.lowStock)}
          subtitle={
            totals.lowStock === 0
              ? "Nessuna criticità"
              : "Articoli alla scorta minima"
          }
          warning={totals.lowStock > 0}
        />
      </div>

      {showCategorySplit && (
        <div
          style={{
            display: "flex",
            gap: 8,
            marginBottom: 14,
            flexWrap: "wrap",
          }}
        >
          {(
            [
              upholsteryEnabled
                ? { key: "tappezzeria" as const, label: "Magazzino Tappezzeria" }
                : null,
              biminiEnabled
                ? { key: "bimini" as const, label: "Magazzino Bimini" }
                : null,
              teliEnabled
                ? { key: "teli" as const, label: "Magazzino Teli" }
                : null,
              { key: "altri" as const, label: "Altri articoli" },
            ].filter(Boolean) as {
              key: "tappezzeria" | "bimini" | "teli" | "altri";
              label: string;
            }[]
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setItemCategoryTab(tab.key);
                closeKitEditor();
              }}
              style={{
                padding: "9px 16px",
                borderRadius: 8,
                border:
                  itemCategoryTab === tab.key
                    ? "1px solid #2563eb"
                    : "1px solid var(--border-color)",
                background:
                  itemCategoryTab === tab.key
                    ? "rgba(37,99,235,0.12)"
                    : "var(--card)",
                color:
                  itemCategoryTab === tab.key
                    ? "#2563eb"
                    : "var(--foreground)",
                cursor: "pointer",
                fontWeight: 800,
                fontSize: 13,
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {/* RICERCA E FILTRI */}

      <div
        style={{
          display: "flex",
          gap: 12,
          alignItems: "center",
          flexWrap: "wrap",
          padding: 14,
          marginBottom: 16,
          background: "var(--card)",
          border:
            "1px solid var(--border-color)",
          borderRadius: 12,
        }}
      >
        <div
          style={{
            position: "relative",
            flex: "1 1 350px",
          }}
        >
          <span
            style={{
              position: "absolute",
              left: 13,
              top: "50%",
              transform: "translateY(-50%)",
              opacity: 0.5,
            }}
          >
            ⌕
          </span>

          <input
            value={search}
            onChange={(e) =>
              setSearch(e.target.value)
            }
            placeholder="Cerca codice, scanner o descrizione..."
            style={{
              width: "100%",
              boxSizing: "border-box",
              padding:
                "11px 14px 11px 38px",
              background:
                "var(--input-bg)",
              color:
                "var(--foreground)",
              border:
                "1px solid var(--border-color)",
              borderRadius: 8,
              outline: "none",
              fontSize: 14,
            }}
          />
        </div>

        <button
          type="button"
          onClick={() =>
            setOnlyLowStock(!onlyLowStock)
          }
          style={{
            padding: "11px 15px",
            borderRadius: 8,

            border: onlyLowStock
              ? "1px solid #ef4444"
              : "1px solid var(--border-color)",

            background: onlyLowStock
              ? "rgba(239, 68, 68, 0.15)"
              : "var(--input-bg)",

            color:
              "var(--foreground)",
            cursor: "pointer",
            fontWeight: 700,
            whiteSpace: "nowrap",
          }}
        >
          {onlyLowStock ? "✓ " : ""}
          Solo scorte basse
        </button>

        <div
          style={{
            fontSize: 13,
            opacity: 0.6,
            padding: "0 5px",
          }}
        >
          {filteredItems.length} risultati
        </div>
      </div>

      {/* TABELLA */}

      <div
        style={{
          border:
            "1px solid var(--border-color)",
          borderRadius: 12,
          overflow: "hidden",
          background: "var(--card)",
        }}
      >
        <div
          style={{
            overflowX: "auto",
          }}
        >
          <table
            style={{
              width: "100%",
              minWidth:
                canViewPrices ||
                canViewInventoryValue
                  ? 1200
                  : 900,
              borderCollapse:
                "collapse",
            }}
          >
            <thead>
              <tr
                style={{
                  background:
                    "var(--table-head)",
                }}
              >
                <th style={headerStyle}>
                  Codice articolo
                </th>

                <th style={headerStyle}>
                  Codice scanner
                </th>

                <th style={headerStyle}>
                  Descrizione
                </th>

                {canViewPrices && (
                  <th style={headerRightStyle}>
                    Prezzo
                  </th>
                )}

                <th style={headerCenterStyle}>
                  Giacenza
                </th>

                <th style={headerCenterStyle}>
                  Scorta min.
                </th>

                <th style={headerCenterStyle}>
                  In ordine
                </th>

                {canViewInventoryValue && (
                  <th style={headerRightStyle}>
                    Valore
                  </th>
                )}

                {showCategorySplit && (
                  <th style={headerStyle}>
                    Categoria
                  </th>
                )}

                {showActionsColumn && (
                  <th style={headerStyle}>
                    Azioni
                  </th>
                )}
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td
                    colSpan={tableColumnCount}
                    style={emptyStyle}
                  >
                    Caricamento articoli...
                  </td>
                </tr>
              ) : filteredItems.length === 0 ? (
                <tr>
                  <td
                    colSpan={tableColumnCount}
                    style={emptyStyle}
                  >
                    Nessun articolo trovato.
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const atMinStock =
                    item.min_stock > 0 &&
                    item.stock === item.min_stock;

                  const lowStock =
                    isLowStock(item) && !atMinStock;

                  const kitOpen =
                    openKitItemId === item.id;

                  return (
                    <React.Fragment key={item.id}>
                    <tr
                      style={{
                        borderBottom:
                          "1px solid var(--border-color)",

                        background:
                          lowStock
                            ? "rgba(239, 68, 68, 0.08)"
                            : atMinStock
                            ? "rgba(217, 119, 6, 0.035)"
                            : "transparent",
                      }}
                    >
                      <td style={cellStyle}>
                        <Link
                          href={`/items/${item.id}`}
                          style={{
                            color: "inherit",
                            textDecoration:
                              "none",
                            fontWeight: 750,
                          }}
                        >
                          {item.supplier_code ||
                            "-"}
                        </Link>
                      </td>

                      <td style={cellStyle}>
                        <span
                          style={{
                            fontFamily:
                              "monospace",
                            fontSize: 13,
                            padding:
                              "4px 7px",
                            border:
                              "1px solid var(--border-color)",
                            borderRadius: 5,
                            background:
                              "var(--input-bg)",
                          }}
                        >
                          {item.code || "-"}
                        </span>
                      </td>

                      <td style={cellStyle}>
                        <Link
                          href={`/items/${item.id}`}
                          style={{
                            color: "inherit",
                            textDecoration:
                              "none",
                          }}
                        >
                          {item.description ||
                            "-"}
                        </Link>
                      </td>

                      {canViewPrices && (
                        <td style={rightCellStyle}>
                          {formatEuro(
                            item.price
                          )}
                        </td>
                      )}

                      <td style={centerCellStyle}>
                        <StockBadge
                          stock={item.stock}
                          minStock={
                            item.min_stock
                          }
                        />
                      </td>

                      <td style={centerCellStyle}>
                        {item.min_stock > 0
                          ? item.min_stock
                          : "—"}
                      </td>

                      <td style={centerCellStyle}>
                        {item.on_order > 0 ? (
                          <span
                            style={{
                              display:
                                "inline-block",
                              minWidth: 34,
                              padding:
                                "4px 9px",
                              borderRadius: 20,
                              background:
                                "rgba(59, 130, 246, 0.15)",
                              fontWeight: 800,
                            }}
                          >
                            {item.on_order}
                          </span>
                        ) : (
                          <span
                            style={{
                              opacity: 0.4,
                            }}
                          >
                            —
                          </span>
                        )}
                      </td>

                      {canViewInventoryValue && (
                        <td style={rightCellStyle}>
                          <strong>
                            {formatEuro(
                              item.stock *
                                item.price
                            )}
                          </strong>
                        </td>
                      )}

                      {showCategorySplit && (
                        <td style={cellStyle}>
                          <select
                            value={
                              item.category === "Tappezzeria" ||
                              item.category === "Bimini" ||
                              item.category === "Teli"
                                ? item.category
                                : "Altro"
                            }
                            onChange={(e) =>
                              updateItemCategory(item.id, e.target.value)
                            }
                            style={{
                              padding: "6px 9px",
                              borderRadius: 7,
                              border: "1px solid var(--border-color)",
                              background: "var(--input-bg)",
                              color: "var(--foreground)",
                              fontSize: 12,
                            }}
                          >
                            <option value="Tappezzeria">Tappezzeria</option>
                            <option value="Bimini">Bimini</option>
                            <option value="Teli">Teli</option>
                            <option value="Altro">Altro</option>
                          </select>
                        </td>
                      )}

                      {showActionsColumn && (
                        <td style={cellStyle}>
                          <button
                            type="button"
                            onClick={() =>
                              kitOpen
                                ? closeKitEditor()
                                : isBiminiTabActive
                                ? openBiminiKitEditor(item)
                                : isTeliTabActive
                                ? openTeliKitEditor(item)
                                : openKitEditor(item)
                            }
                            style={{
                              padding: "7px 11px",
                              borderRadius: 7,
                              border:
                                "1px solid rgba(37,99,235,0.35)",
                              background:
                                "rgba(37,99,235,0.08)",
                              color: "#2563eb",
                              cursor: "pointer",
                              fontWeight: 750,
                              fontSize: 12,
                              whiteSpace: "nowrap",
                            }}
                          >
                            {kitOpen ? "Chiudi" : "+ Registra kit"}
                          </button>
                        </td>
                      )}
                    </tr>

                    {showActionsColumn && kitOpen && isBiminiTabActive && (
                      <tr>
                        <td
                          colSpan={tableColumnCount}
                          style={{
                            padding: "14px 16px",
                            background:
                              "rgba(37,99,235,0.05)",
                            borderBottom:
                              "1px solid var(--border-color)",
                          }}
                        >
                          <div
                            style={{
                              marginBottom: 10,
                              fontSize: 12,
                              fontWeight: 850,
                            }}
                          >
                            Registra nuovo kit Bimini in giacenza —{" "}
                            {item.supplier_code || item.code}
                          </div>

                          {!hasBiminiChoices() && (
                            <div
                              style={{
                                marginBottom: 10,
                                padding: "9px 11px",
                                borderRadius: 8,
                                border:
                                  "1px solid rgba(250,204,21,0.4)",
                                background:
                                  "rgba(250,204,21,0.10)",
                                fontSize: 11,
                              }}
                            >
                              Configura almeno un Colore in Gestione
                              Bimini prima di registrare un kit.
                            </div>
                          )}

                          {kitError && (
                            <div
                              style={{
                                marginBottom: 10,
                                padding: "9px 11px",
                                borderRadius: 8,
                                border:
                                  "1px solid rgba(239,68,68,0.35)",
                                background:
                                  "rgba(239,68,68,0.08)",
                                color: "#b91c1c",
                                fontSize: 11,
                                fontWeight: 700,
                              }}
                            >
                              {kitError}
                            </div>
                          )}

                          {kitMessage && (
                            <div
                              style={{
                                marginBottom: 10,
                                padding: "9px 11px",
                                borderRadius: 8,
                                border:
                                  "1px solid rgba(34,197,94,0.35)",
                                background:
                                  "rgba(34,197,94,0.08)",
                                color: "#166534",
                                fontSize: 11,
                                fontWeight: 700,
                              }}
                            >
                              {kitMessage}
                            </div>
                          )}

                          <div
                            style={{
                              display: "flex",
                              flexWrap: "wrap",
                              gap: 10,
                              alignItems: "flex-end",
                            }}
                          >
                            <KitField label="Matricola">
                              <input
                                type="number"
                                min="1"
                                max="10000"
                                step="1"
                                value={biminiKitDraft.matricola}
                                onChange={(e) =>
                                  setBiminiKitDraft((current) => ({
                                    ...current,
                                    matricola: e.target.value,
                                  }))
                                }
                                style={kitInputStyle}
                              />
                            </KitField>

                            <KitField label="Codice scanner">
                              <input
                                value={biminiKitDraft.scannerCode}
                                onChange={(e) =>
                                  setBiminiKitDraft((current) => ({
                                    ...current,
                                    scannerCode: e.target.value,
                                  }))
                                }
                                style={kitInputStyle}
                              />
                            </KitField>

                            <KitField label="Prezzo kit">
                              <input
                                type="number"
                                min="0.01"
                                step="0.01"
                                value={biminiKitDraft.unitPrice}
                                onChange={(e) =>
                                  setBiminiKitDraft((current) => ({
                                    ...current,
                                    unitPrice: e.target.value,
                                  }))
                                }
                                style={kitInputStyle}
                              />
                            </KitField>

                            <KitField label="Colore">
                              <select
                                value={biminiKitDraft.color}
                                onChange={(e) =>
                                  setBiminiKitDraft((current) => ({
                                    ...current,
                                    color: e.target.value,
                                  }))
                                }
                                style={kitInputStyle}
                              >
                                {biminiOptions.map((option) => (
                                  <option key={option.id} value={option.name}>
                                    {option.name}
                                  </option>
                                ))}
                              </select>
                            </KitField>

                            <KitField label="Nota (facoltativa)">
                              <input
                                value={biminiKitDraft.note}
                                onChange={(e) =>
                                  setBiminiKitDraft((current) => ({
                                    ...current,
                                    note: e.target.value,
                                  }))
                                }
                                style={kitInputStyle}
                              />
                            </KitField>

                            {boatBiminiRequestsFor(item.id).length > 0 && (
                              <KitField label="Assegna a battello">
                                <select
                                  value={biminiKitDraft.boatBiminiId}
                                  onChange={(e) =>
                                    setBiminiKitDraft((current) => ({
                                      ...current,
                                      boatBiminiId: e.target.value,
                                    }))
                                  }
                                  style={kitInputStyle}
                                >
                                  <option value="">Lascia in giacenza</option>
                                  {boatBiminiRequestsFor(item.id).map(
                                    (request) => (
                                      <option
                                        key={request.id}
                                        value={request.id}
                                      >
                                        {`Battello N. ${request.boatOrderNumber} — ${request.boatModel} — ${request.color}`}
                                      </option>
                                    )
                                  )}
                                </select>
                              </KitField>
                            )}

                            <button
                              type="button"
                              onClick={() => saveBiminiKit(item)}
                              disabled={kitSaving || !hasBiminiChoices()}
                              style={{
                                minHeight: 38,
                                padding: "0 16px",
                                borderRadius: 8,
                                border: "1px solid #1d4ed8",
                                background: "#2563eb",
                                color: "white",
                                cursor: kitSaving
                                  ? "not-allowed"
                                  : "pointer",
                                fontWeight: 850,
                                fontSize: 12,
                                opacity:
                                  kitSaving || !hasBiminiChoices()
                                    ? 0.55
                                    : 1,
                              }}
                            >
                              {kitSaving
                                ? "Salvataggio..."
                                : "Salva kit"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}

                    {showActionsColumn && kitOpen && isTeliTabActive && (
                      <tr>
                        <td
                          colSpan={tableColumnCount}
                          style={{
                            padding: "14px 16px",
                            background:
                              "rgba(37,99,235,0.05)",
                            borderBottom:
                              "1px solid var(--border-color)",
                          }}
                        >
                          <div
                            style={{
                              marginBottom: 10,
                              fontSize: 12,
                              fontWeight: 850,
                            }}
                          >
                            Registra nuovo kit Teli in giacenza —{" "}
                            {item.supplier_code || item.code}
                          </div>

                          {!hasTeliChoices() && (
                            <div
                              style={{
                                marginBottom: 10,
                                padding: "9px 11px",
                                borderRadius: 8,
                                border:
                                  "1px solid rgba(250,204,21,0.4)",
                                background:
                                  "rgba(250,204,21,0.10)",
                                fontSize: 11,
                              }}
                            >
                              Configura almeno un Colore in Gestione
                              Teli prima di registrare un kit.
                            </div>
                          )}

                          {kitError && (
                            <div
                              style={{
                                marginBottom: 10,
                                padding: "9px 11px",
                                borderRadius: 8,
                                border:
                                  "1px solid rgba(239,68,68,0.35)",
                                background:
                                  "rgba(239,68,68,0.08)",
                                color: "#b91c1c",
                                fontSize: 11,
                                fontWeight: 700,
                              }}
                            >
                              {kitError}
                            </div>
                          )}

                          {kitMessage && (
                            <div
                              style={{
                                marginBottom: 10,
                                padding: "9px 11px",
                                borderRadius: 8,
                                border:
                                  "1px solid rgba(34,197,94,0.35)",
                                background:
                                  "rgba(34,197,94,0.08)",
                                color: "#166534",
                                fontSize: 11,
                                fontWeight: 700,
                              }}
                            >
                              {kitMessage}
                            </div>
                          )}

                          <div
                            style={{
                              display: "flex",
                              flexWrap: "wrap",
                              gap: 10,
                              alignItems: "flex-end",
                            }}
                          >
                            <KitField label="Tipo">
                              <select
                                value={teliKitDraft.tipo}
                                onChange={(e) =>
                                  setTeliKitDraft((current) => ({
                                    ...current,
                                    tipo: e.target.value,
                                    boatTeliId: "",
                                  }))
                                }
                                style={kitInputStyle}
                              >
                                {TELI_TIPI.map((option) => (
                                  <option key={option} value={option}>
                                    {option}
                                  </option>
                                ))}
                              </select>
                            </KitField>

                            <KitField label="Matricola">
                              <input
                                type="number"
                                min="1"
                                max="10000"
                                step="1"
                                value={teliKitDraft.matricola}
                                onChange={(e) =>
                                  setTeliKitDraft((current) => ({
                                    ...current,
                                    matricola: e.target.value,
                                  }))
                                }
                                style={kitInputStyle}
                              />
                            </KitField>

                            <KitField label="Codice scanner">
                              <input
                                value={teliKitDraft.scannerCode}
                                onChange={(e) =>
                                  setTeliKitDraft((current) => ({
                                    ...current,
                                    scannerCode: e.target.value,
                                  }))
                                }
                                style={kitInputStyle}
                              />
                            </KitField>

                            <KitField label="Prezzo kit">
                              <input
                                type="number"
                                min="0.01"
                                step="0.01"
                                value={teliKitDraft.unitPrice}
                                onChange={(e) =>
                                  setTeliKitDraft((current) => ({
                                    ...current,
                                    unitPrice: e.target.value,
                                  }))
                                }
                                style={kitInputStyle}
                              />
                            </KitField>

                            <KitField label="Colore">
                              <select
                                value={teliKitDraft.color}
                                onChange={(e) =>
                                  setTeliKitDraft((current) => ({
                                    ...current,
                                    color: e.target.value,
                                  }))
                                }
                                style={kitInputStyle}
                              >
                                {teliOptions.map((option) => (
                                  <option key={option.id} value={option.name}>
                                    {option.name}
                                  </option>
                                ))}
                              </select>
                            </KitField>

                            <KitField label="Nota (facoltativa)">
                              <input
                                value={teliKitDraft.note}
                                onChange={(e) =>
                                  setTeliKitDraft((current) => ({
                                    ...current,
                                    note: e.target.value,
                                  }))
                                }
                                style={kitInputStyle}
                              />
                            </KitField>

                            {boatTeliRequestsFor(item.id, teliKitDraft.tipo).length > 0 && (
                              <KitField label="Assegna a battello">
                                <select
                                  value={teliKitDraft.boatTeliId}
                                  onChange={(e) =>
                                    setTeliKitDraft((current) => ({
                                      ...current,
                                      boatTeliId: e.target.value,
                                    }))
                                  }
                                  style={kitInputStyle}
                                >
                                  <option value="">Lascia in giacenza</option>
                                  {boatTeliRequestsFor(item.id, teliKitDraft.tipo).map(
                                    (request) => (
                                      <option
                                        key={request.id}
                                        value={request.id}
                                      >
                                        {`Battello N. ${request.boatOrderNumber} — ${request.boatModel} — ${request.color}`}
                                      </option>
                                    )
                                  )}
                                </select>
                              </KitField>
                            )}

                            <button
                              type="button"
                              onClick={() => saveTeliKit(item)}
                              disabled={kitSaving || !hasTeliChoices()}
                              style={{
                                minHeight: 38,
                                padding: "0 16px",
                                borderRadius: 8,
                                border: "1px solid #1d4ed8",
                                background: "#2563eb",
                                color: "white",
                                cursor: kitSaving
                                  ? "not-allowed"
                                  : "pointer",
                                fontWeight: 850,
                                fontSize: 12,
                                opacity:
                                  kitSaving || !hasTeliChoices()
                                    ? 0.55
                                    : 1,
                              }}
                            >
                              {kitSaving
                                ? "Salvataggio..."
                                : "Salva kit"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}

                    {showActionsColumn && kitOpen && !isBiminiTabActive && !isTeliTabActive && (
                      <tr>
                        <td
                          colSpan={tableColumnCount}
                          style={{
                            padding: "14px 16px",
                            background:
                              "rgba(37,99,235,0.05)",
                            borderBottom:
                              "1px solid var(--border-color)",
                          }}
                        >
                          <div
                            style={{
                              marginBottom: 10,
                              fontSize: 12,
                              fontWeight: 850,
                            }}
                          >
                            Registra nuovo kit in giacenza —{" "}
                            {item.supplier_code || item.code}
                          </div>

                          {!hasUpholsteryChoices() && (
                            <div
                              style={{
                                marginBottom: 10,
                                padding: "9px 11px",
                                borderRadius: 8,
                                border:
                                  "1px solid rgba(250,204,21,0.4)",
                                background:
                                  "rgba(250,204,21,0.10)",
                                fontSize: 11,
                              }}
                            >
                              Configura almeno un Colore, un valore
                              in Dettagli e loghi, una Cucitura e
                              una Trapuntatura in Gestione
                              Tappezzerie prima di registrare un
                              kit.
                            </div>
                          )}

                          {kitError && (
                            <div
                              style={{
                                marginBottom: 10,
                                padding: "9px 11px",
                                borderRadius: 8,
                                border:
                                  "1px solid rgba(239,68,68,0.35)",
                                background:
                                  "rgba(239,68,68,0.08)",
                                color: "#b91c1c",
                                fontSize: 11,
                                fontWeight: 700,
                              }}
                            >
                              {kitError}
                            </div>
                          )}

                          {kitMessage && (
                            <div
                              style={{
                                marginBottom: 10,
                                padding: "9px 11px",
                                borderRadius: 8,
                                border:
                                  "1px solid rgba(34,197,94,0.35)",
                                background:
                                  "rgba(34,197,94,0.08)",
                                color: "#166534",
                                fontSize: 11,
                                fontWeight: 700,
                              }}
                            >
                              {kitMessage}
                            </div>
                          )}

                          <div
                            style={{
                              display: "flex",
                              flexWrap: "wrap",
                              gap: 10,
                              alignItems: "flex-end",
                            }}
                          >
                            <KitField label="Matricola">
                              <input
                                type="number"
                                min="1"
                                max="10000"
                                step="1"
                                value={kitDraft.matricola}
                                onChange={(e) =>
                                  setKitDraft((current) => ({
                                    ...current,
                                    matricola: e.target.value,
                                  }))
                                }
                                style={kitInputStyle}
                              />
                            </KitField>

                            <KitField label="Codice scanner">
                              <input
                                value={kitDraft.scannerCode}
                                onChange={(e) =>
                                  setKitDraft((current) => ({
                                    ...current,
                                    scannerCode: e.target.value,
                                  }))
                                }
                                style={kitInputStyle}
                              />
                            </KitField>

                            <KitField label="Prezzo kit">
                              <input
                                type="number"
                                min="0.01"
                                step="0.01"
                                value={kitDraft.unitPrice}
                                onChange={(e) =>
                                  setKitDraft((current) => ({
                                    ...current,
                                    unitPrice: e.target.value,
                                  }))
                                }
                                style={kitInputStyle}
                              />
                            </KitField>

                            <KitField label="Colore">
                              <select
                                value={kitDraft.color}
                                onChange={(e) =>
                                  setKitDraft((current) => ({
                                    ...current,
                                    color: e.target.value,
                                  }))
                                }
                                style={kitInputStyle}
                              >
                                {upholsteryOptions.color.map(
                                  (option) => (
                                    <option
                                      key={option.id}
                                      value={option.name}
                                    >
                                      {option.name}
                                    </option>
                                  )
                                )}
                              </select>
                            </KitField>

                            <KitField label="Dettagli e loghi">
                              <select
                                value={kitDraft.detailsLogos}
                                onChange={(e) =>
                                  setKitDraft((current) => ({
                                    ...current,
                                    detailsLogos: e.target.value,
                                  }))
                                }
                                style={kitInputStyle}
                              >
                                {upholsteryOptions.details_logos.map(
                                  (option) => (
                                    <option
                                      key={option.id}
                                      value={option.name}
                                    >
                                      {option.name}
                                    </option>
                                  )
                                )}
                              </select>
                            </KitField>

                            <KitField label="Cucitura">
                              <select
                                value={kitDraft.stitching}
                                onChange={(e) =>
                                  setKitDraft((current) => ({
                                    ...current,
                                    stitching: e.target.value,
                                  }))
                                }
                                style={kitInputStyle}
                              >
                                {upholsteryOptions.stitching.map(
                                  (option) => (
                                    <option
                                      key={option.id}
                                      value={option.name}
                                    >
                                      {option.name}
                                    </option>
                                  )
                                )}
                              </select>
                            </KitField>

                            <KitField label="Trapuntatura">
                              <select
                                value={kitDraft.quilting}
                                onChange={(e) =>
                                  setKitDraft((current) => ({
                                    ...current,
                                    quilting: e.target.value,
                                  }))
                                }
                                style={kitInputStyle}
                              >
                                {upholsteryOptions.quilting.map(
                                  (option) => (
                                    <option
                                      key={option.id}
                                      value={option.name}
                                    >
                                      {option.name}
                                    </option>
                                  )
                                )}
                              </select>
                            </KitField>

                            <KitField label="Nota (facoltativa)">
                              <input
                                value={kitDraft.note}
                                onChange={(e) =>
                                  setKitDraft((current) => ({
                                    ...current,
                                    note: e.target.value,
                                  }))
                                }
                                style={kitInputStyle}
                              />
                            </KitField>

                            {boatRequestsFor(item.id).length > 0 && (
                              <KitField label="Assegna a battello">
                                <select
                                  value={kitDraft.boatUpholsteryId}
                                  onChange={(e) =>
                                    setKitDraft((current) => ({
                                      ...current,
                                      boatUpholsteryId: e.target.value,
                                    }))
                                  }
                                  style={kitInputStyle}
                                >
                                  <option value="">
                                    Automatico (consegna più vicina)
                                  </option>
                                  {boatRequestsFor(item.id).map(
                                    (request) => (
                                      <option
                                        key={request.id}
                                        value={request.id}
                                      >
                                        {`Battello N. ${request.boatOrderNumber} — ${request.boatModel} — ${request.color}`}
                                      </option>
                                    )
                                  )}
                                </select>
                              </KitField>
                            )}

                            <button
                              type="button"
                              onClick={() => saveKit(item)}
                              disabled={
                                kitSaving || !hasUpholsteryChoices()
                              }
                              style={{
                                minHeight: 38,
                                padding: "0 16px",
                                borderRadius: 8,
                                border: "1px solid #1d4ed8",
                                background: "#2563eb",
                                color: "white",
                                cursor: kitSaving
                                  ? "not-allowed"
                                  : "pointer",
                                fontWeight: 850,
                                fontSize: 12,
                                opacity:
                                  kitSaving ||
                                  !hasUpholsteryChoices()
                                    ? 0.55
                                    : 1,
                              }}
                            >
                              {kitSaving
                                ? "Salvataggio..."
                                : "Salva kit"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div
        style={{
          marginTop: 12,
          fontSize: 12,
          opacity: 0.5,
        }}
      >
        Clicca sul codice articolo o sulla descrizione per aprire
        la scheda completa.
      </div>
    </div>
  );
}

/* ---------------- COMPONENTI ---------------- */

function KitField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 4,
        fontSize: 10,
      }}
    >
      <span
        style={{
          opacity: 0.6,
          fontWeight: 800,
          textTransform: "uppercase",
          letterSpacing: 0.4,
        }}
      >
        {label}
      </span>
      {children}
    </label>
  );
}

const kitInputStyle: React.CSSProperties = {
  minHeight: 38,
  padding: "0 10px",
  minWidth: 140,
  border: "1px solid var(--border-color)",
  borderRadius: 7,
  background: "var(--input-bg)",
  color: "var(--foreground)",
  outline: "none",
  fontSize: 12,
};

function SummaryCard({
  title,
  value,
  subtitle,
  warning = false,
}: {
  title: string;
  value: string;
  subtitle: string;
  warning?: boolean;
}) {
  return (
    <div
      style={{
        padding: 18,

        border: warning
          ? "1px solid rgba(239, 68, 68, 0.5)"
          : "1px solid var(--border-color)",

        borderRadius: 12,

        background: warning
          ? "rgba(239, 68, 68, 0.08)"
          : "var(--card)",
      }}
    >
      <div
        style={{
          fontSize: 12,
          textTransform:
            "uppercase",
          letterSpacing: 0.8,
          fontWeight: 700,
          opacity: 0.55,
        }}
      >
        {title}
      </div>

      <div
        style={{
          fontSize: 27,
          fontWeight: 850,
          marginTop: 7,
          letterSpacing: "-0.5px",
        }}
      >
        {warning && "⚠ "}
        {value}
      </div>

      <div
        style={{
          fontSize: 12,
          opacity: 0.55,
          marginTop: 4,
        }}
      >
        {subtitle}
      </div>
    </div>
  );
}

function StockBadge({
  stock,
  minStock,
}: {
  stock: number;
  minStock: number;
}) {
  const critical =
    minStock > 0 &&
    stock < minStock;

  const atMin =
    minStock > 0 &&
    stock === minStock;

  if (critical) {
    return (
      <span
        title={`Scorta minima: ${minStock}`}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 5,

          padding: "5px 10px",

          borderRadius: 20,

          background:
            "rgba(239, 68, 68, 0.18)",

          border:
            "1px solid rgba(239, 68, 68, 0.4)",

          fontWeight: 850,
        }}
      >
        ⚠ {stock}
      </span>
    );
  }

  if (atMin) {
    return (
      <span
        title={`Scorta minima: ${minStock} — da controllare`}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 5,

          padding: "5px 10px",

          borderRadius: 20,

          background:
            "rgba(217, 119, 6, 0.10)",

          border:
            "1px solid rgba(217, 119, 6, 0.22)",

          fontWeight: 700,
        }}
      >
        {stock}
        <span
          style={{
            fontWeight: 500,
            fontSize: 11,
            opacity: 0.75,
          }}
        >
          · da controllare
        </span>
      </span>
    );
  }

  return (
    <span
      style={{
        display: "inline-block",
        minWidth: 34,
        padding: "5px 10px",

        borderRadius: 20,

        background:
          "rgba(34, 197, 94, 0.12)",

        fontWeight: 800,
      }}
    >
      {stock}
    </span>
  );
}

function formatEuro(value: number) {
  return new Intl.NumberFormat("it-IT", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
  }).format(Number(value || 0));
}

function formatDateIt(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return new Intl.DateTimeFormat("it-IT").format(date);
}

/* ---------------- STILI ---------------- */

const primaryButton = {
  display: "inline-block",
  padding: "11px 16px",

  borderRadius: 8,
  border:
    "1px solid var(--foreground)",

  background:
    "var(--foreground)",
  color:
    "var(--background)",

  textDecoration: "none",
  fontWeight: 750,
};

const secondaryButton = {
  display: "inline-block",
  padding: "11px 16px",

  borderRadius: 8,
  border:
    "1px solid var(--border-color)",

  background:
    "var(--card)",
  color:
    "var(--foreground)",

  textDecoration: "none",
  fontWeight: 650,
};

const plafondInputStyle = {
  padding: "9px 10px",
  borderRadius: 8,
  border: "1px solid var(--border-color)",
  background: "var(--card)",
  color: "var(--foreground)",
  fontSize: 13,
  outline: "none",
};

const warehousePdfButton = {
  display: "inline-block",
  padding: "11px 16px",

  borderRadius: 8,
  border:
    "1px solid var(--border-color)",

  background:
    "var(--card)",
  color:
    "var(--foreground)",

  cursor: "pointer",
  fontWeight: 750,
};

const detailedPdfButton = {
  display: "inline-block",
  padding: "11px 16px",

  borderRadius: 8,
  border:
    "1px solid rgba(59,130,246,0.45)",

  background:
    "rgba(59,130,246,0.12)",

  color:
    "var(--foreground)",

  cursor: "pointer",
  fontWeight: 750,
};

const lowStockPdfButton = {
  display: "inline-block",
  padding: "11px 16px",

  borderRadius: 8,
  border:
    "1px solid rgba(239,68,68,0.45)",

  background:
    "rgba(239,68,68,0.12)",

  color:
    "var(--foreground)",

  cursor: "pointer",
  fontWeight: 750,
};

const headerStyle = {
  padding: "13px 14px",
  textAlign: "left" as const,

  fontSize: 12,
  textTransform:
    "uppercase" as const,
  letterSpacing: 0.5,

  opacity: 0.7,

  borderBottom:
    "1px solid var(--border-color)",

  whiteSpace:
    "nowrap" as const,
};

const headerCenterStyle = {
  ...headerStyle,
  textAlign: "center" as const,
};

const headerRightStyle = {
  ...headerStyle,
  textAlign: "right" as const,
};

const cellStyle = {
  padding: "12px 14px",
  fontSize: 14,
};

const centerCellStyle = {
  ...cellStyle,
  textAlign: "center" as const,
};

const rightCellStyle = {
  ...cellStyle,
  textAlign: "right" as const,
  whiteSpace:
    "nowrap" as const,
};

const emptyStyle = {
  padding: 45,
  textAlign: "center" as const,
  opacity: 0.55,
};