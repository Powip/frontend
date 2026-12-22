"use client";

import { useEffect, useRef, useState } from "react";
import {
  Card,
  CardTitle,
  ErrorNotice,
  FieldError,
  FieldSelect,
  formatDay,
  formatSoles,
} from "@/app/configuracion/integraciones/mercourier/_components/mercourierUi";
import {
  agencyChargeMessage,
  agencyDocumentMessage,
  defaultPickup,
  firstShippingDay,
  isAgencyDistrict,
  isSunday,
  pickupProblem,
  SUNDAY_MESSAGE,
  shiftLabel,
  shipmentNotices,
} from "@/components/dinsides/dinsidesRules";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  createDinsidesShipment,
  DINSIDES_PAYMENT_LABELS,
  type DinsidesAccount,
  type DinsidesAgency,
  type DinsidesDistrict,
  type DinsidesDocumentType,
  type DinsidesPaymentMethod,
  type DinsidesService,
  type DinsidesShipmentData,
  type DinsidesShipmentInput,
  type DinsidesSize,
  type DinsidesUiError,
  dinsidesPrice,
  getDinsidesAgencies,
  toDinsidesUiError,
  validateDinsidesShipment,
} from "@/services/dinsidesService";
import { DinsidesFieldErrors, newIdempotencyKey, shalomKeyProblem, todayLima } from "./dinsidesUi";

/** Datos que se pueden llenar desde una venta de Powip (botón de la guía). */
export interface DinsidesDraft {
  orderId?: string;
  referenciaExterna?: string;
  nombre?: string;
  telefono?: string;
  documento?: string;
  linea?: string;
  distrito?: string;
  montoCobro?: number;
  contenido?: string;
}

interface Props {
  account: DinsidesAccount;
  districts: DinsidesDistrict[];
  /** Marca elegida en la conexión (alias `M-…`). */
  brand: string | null;
  draft?: DinsidesDraft;
  /** Sin tarjeta alrededor (dentro de un diálogo). */
  bare?: boolean;
  onCreated: (shipment: DinsidesShipmentData) => void;
}

interface FormState {
  nombre: string;
  telefono: string;
  documento: string;
  servicio: string;
  tamano: string;
  distrito: string;
  linea: string;
  contenido: string;
  metodoCobro: DinsidesPaymentMethod;
  montoCobro: string;
  fechaEnvio: string;
  referenciaExterna: string;
  observaciones: string;
  recojoDireccion: string;
  recojoTurno: string;
  // Agencia (Shalom)
  departamento: string;
  agenciaDestino: string;
  tipoDocumento: DinsidesDocumentType;
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  claveRecojo: string;
  contenidoShalom: string;
  pagaFlete: "comprador" | "tienda";
  direccionFinal: string;
}

const SHALOM_CONTENTS = [
  { value: "ropa", label: "Ropa" },
  { value: "docs", label: "Documentos" },
  { value: "art", label: "Artículos varios" },
  { value: "electro", label: "Electrónicos" },
];

function toInput(
  form: FormState,
  brand: string | null,
  orderId?: string,
  allowDuplicate = false,
): DinsidesShipmentInput {
  const agency = form.servicio === "agencia";
  const input: DinsidesShipmentInput = {
    nombre: form.nombre.trim(),
    telefono: form.telefono.trim(),
    servicio: form.servicio as DinsidesService,
    tamano: form.tamano as DinsidesSize,
    contenido: form.contenido.trim(),
    // Shalom no cobra al entregar: el comprador recoge en la agencia.
    metodoCobro: agency ? "no_cobrar" : form.metodoCobro,
    montoCobro: agency || form.metodoCobro === "no_cobrar" ? 0 : Number(form.montoCobro),
    fechaEnvio: form.fechaEnvio,
  };
  if (brand) input.marca = brand;
  if (orderId) input.orderId = orderId;
  if (allowDuplicate) input.permitirDuplicado = true;
  if (form.documento.trim()) input.documento = form.documento.trim();
  if (form.referenciaExterna.trim()) input.referenciaExterna = form.referenciaExterna.trim();
  if (form.observaciones.trim()) input.observaciones = form.observaciones.trim();
  if (form.recojoDireccion) input.recojoDireccion = form.recojoDireccion;
  if (form.recojoTurno) input.recojoTurno = form.recojoTurno as "manana" | "tarde";
  if (agency) {
    input.agencia = {
      agenciaDestino: Number(form.agenciaDestino),
      tipoDocumento: form.tipoDocumento,
      nombres: form.nombres.trim(),
      claveRecojo: form.claveRecojo,
      pagaFlete: form.pagaFlete,
      ...(form.tipoDocumento !== "ruc" && form.apellidoPaterno.trim()
        ? { apellidoPaterno: form.apellidoPaterno.trim() }
        : {}),
      ...(form.tipoDocumento === "dni" && form.apellidoMaterno.trim()
        ? { apellidoMaterno: form.apellidoMaterno.trim() }
        : {}),
      ...(form.contenidoShalom
        ? { contenido: form.contenidoShalom as "docs" | "ropa" | "art" | "electro" }
        : {}),
      ...(form.direccionFinal.trim() ? { direccionFinal: form.direccionFinal.trim() } : {}),
    };
  } else {
    input.direccion = {
      distrito: form.distrito,
      ...(form.linea.trim() ? { linea: form.linea.trim() } : {}),
    };
  }
  return input;
}

/** Avisos de Dinsides sobre el envío aceptado (cambió la fecha, flete por confirmar…). */
function ShipmentNotices({ data }: { data: DinsidesShipmentData }) {
  const notices = shipmentNotices(data);
  if (!notices.length) return null;
  return (
    <ul
      className="mt-2 list-disc space-y-1 pl-5 text-xs text-yellow-800 dark:text-yellow-300"
      data-testid="dins-notices"
    >
      {notices.map((notice) => (
        <li key={notice}>{notice}</li>
      ))}
    </ul>
  );
}

/**
 * Registra un envío en dos pasos: «Revisar envío» lo valida en Dinsides sin crearlo y muestra el precio;
 * «Registrar envío» lo crea. Un doble clic o un reintento no crea dos envíos (misma llave de registro).
 * Con el servicio «agencia» pide la agencia Shalom de destino y quién recoge; la clave de recojo no se guarda en Powip.
 */
export function DinsidesShipmentForm({ account, districts, brand, draft, bare, onCreated }: Props) {
  const brandInfo = account.brands.find((item) => item.alias === brand) ?? account.brands[0];
  const pickups = brandInfo?.pickupAddresses ?? [];

  const emptyForm = (): FormState => ({
    nombre: draft?.nombre ?? "",
    telefono: draft?.telefono ?? "",
    documento: draft?.documento ?? "",
    servicio:
      account.services.find((option) => option.value === "entrega")?.value ??
      account.services[0]?.value ??
      "entrega",
    tamano:
      account.sizes.find((option) => option.value === "estandar")?.value ??
      account.sizes[0]?.value ??
      "estandar",
    distrito: districts.some((item) => item.name === draft?.distrito)
      ? (draft?.distrito ?? "")
      : "",
    linea: draft?.linea ?? "",
    contenido: draft?.contenido ?? "",
    metodoCobro: draft?.montoCobro ? "efectivo" : "no_cobrar",
    montoCobro: draft?.montoCobro ? String(draft.montoCobro) : "",
    fechaEnvio: firstShippingDay(todayLima()),
    referenciaExterna: draft?.referenciaExterna ?? "",
    observaciones: "",
    recojoDireccion: defaultPickup(pickups),
    recojoTurno: "",
    departamento: "",
    agenciaDestino: "",
    tipoDocumento: "dni",
    nombres: "",
    apellidoPaterno: "",
    apellidoMaterno: "",
    claveRecojo: "",
    contenidoShalom: "ropa",
    pagaFlete: "comprador",
    direccionFinal: "",
  });

  const [form, setForm] = useState<FormState>(emptyForm);
  const [review, setReview] = useState<DinsidesShipmentData | null>(null);
  const [busy, setBusy] = useState<"review" | "create" | null>(null);
  const [error, setError] = useState<DinsidesUiError | null>(null);
  const [created, setCreated] = useState<{
    shipment: DinsidesShipmentData;
    replayed: boolean;
  } | null>(null);
  const [agencies, setAgencies] = useState<DinsidesAgency[] | null>(null);
  const [agenciesError, setAgenciesError] = useState<DinsidesUiError | null>(null);
  const idempotencyKey = useRef<string>(newIdempotencyKey());
  /** La persona confirmó que no es el envío que Dinsides ve repetido. Se olvida al cambiar un dato. */
  const allowDuplicate = useRef(false);

  const agency = form.servicio === "agencia";

  // Las agencias Shalom se cargan solo cuando se elige el servicio «agencia».
  useEffect(() => {
    if (!agency || agencies) return;
    let cancelled = false;
    setAgenciesError(null);
    getDinsidesAgencies()
      .then((result) => !cancelled && setAgencies(result))
      .catch(
        (err) =>
          !cancelled &&
          setAgenciesError(
            toDinsidesUiError(err, "No se pudo cargar la lista de agencias Shalom."),
          ),
      );
    return () => {
      cancelled = true;
    };
  }, [agency, agencies]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setReview(null);
    setError(null);
    idempotencyKey.current = newIdempotencyKey();
    allowDuplicate.current = false;
  };

  const departments = [
    ...new Set(
      (agencies ?? []).map((item) => item.department).filter((value): value is string => !!value),
    ),
  ].sort((a, b) => a.localeCompare(b, "es"));
  const visibleAgencies = (agencies ?? []).filter(
    (item) => !form.departamento || item.department === form.departamento,
  );

  const charges = !agency && form.metodoCobro !== "no_cobrar";
  const amount = Number(form.montoCobro);
  const amountOk = !charges || (amount > 0 && Number.isFinite(amount));
  const keyProblem = agency && form.claveRecojo ? shalomKeyProblem(form.claveRecojo) : null;
  const agencyOk =
    !agency ||
    (!!form.agenciaDestino &&
      !!form.documento.trim() &&
      !!form.nombres.trim() &&
      (form.tipoDocumento === "ruc" || !!form.apellidoPaterno.trim()) &&
      (form.tipoDocumento !== "dni" || !!form.apellidoMaterno.trim()) &&
      !!form.claveRecojo &&
      !keyProblem);
  // «Shalom», «Olva» y «Marvisur» como distrito: el paquete va a esa agencia en Lima.
  const agencyDistrict = !agency && isAgencyDistrict(form.distrito);
  const agencyCharge = agencyDistrict && form.servicio === "entrega" && charges;
  const dateProblem = isSunday(form.fechaEnvio) ? SUNDAY_MESSAGE : null;
  const pickupIssue = pickupProblem(pickups, form.recojoDireccion, form.servicio);
  const complete =
    !dateProblem &&
    !pickupIssue &&
    !agencyCharge &&
    (!agencyDistrict || !!form.documento.trim()) &&
    !!form.nombre.trim() &&
    !!form.telefono.trim() &&
    !!form.contenido.trim() &&
    !!form.fechaEnvio &&
    (agency || !!form.distrito) &&
    amountOk &&
    agencyOk;

  const handleReview = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!complete || busy) return;
    setBusy("review");
    setError(null);
    setCreated(null);
    try {
      setReview(
        (
          await validateDinsidesShipment(
            toInput(form, brand, draft?.orderId, allowDuplicate.current),
          )
        ).shipment,
      );
    } catch (err) {
      setError(toDinsidesUiError(err, "No se pudo revisar el envío. Vuelve a intentar."));
    } finally {
      setBusy(null);
    }
  };

  const handleCreate = async () => {
    if (!review || busy) return;
    setBusy("create");
    setError(null);
    try {
      const result = await createDinsidesShipment(
        toInput(form, brand, draft?.orderId, allowDuplicate.current),
        idempotencyKey.current,
      );
      setCreated({ shipment: result.shipment, replayed: result.replayed });
      onCreated(result.shipment);
      setForm(emptyForm());
      setReview(null);
      idempotencyKey.current = newIdempotencyKey();
      allowDuplicate.current = false;
    } catch (err) {
      const failure = toDinsidesUiError(err, "No se pudo registrar el envío. Vuelve a intentar.");
      setError(failure);
      // Con «envío igual» hay que revisar otra vez si la persona confirma que son dos.
      if (failure.code === "ENVIO_DUPLICADO") setReview(null);
    } finally {
      setBusy(null);
    }
  };

  const price = dinsidesPrice(review);
  const body = (
    <>
      {created && (
        <div
          className="mb-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
          data-testid="dins-created"
        >
          {created.replayed
            ? "Este envío ya estaba registrado. Su código es "
            : "Envío registrado. Código "}
          <b>{created.shipment.codigo}</b>.
          <ShipmentNotices data={created.shipment} />
        </div>
      )}

      <form onSubmit={handleReview} className="grid gap-4 md:grid-cols-2">
        <div>
          <Label htmlFor="dins-service" className="mb-2 block">
            Servicio
          </Label>
          <FieldSelect
            id="dins-service"
            value={form.servicio}
            onChange={(e) => set("servicio", e.target.value)}
          >
            {account.services.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </FieldSelect>
        </div>
        <div>
          <Label htmlFor="dins-size" className="mb-2 block">
            Tamaño del paquete
          </Label>
          <FieldSelect
            id="dins-size"
            value={form.tamano}
            onChange={(e) => set("tamano", e.target.value)}
          >
            {account.sizes.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </FieldSelect>
        </div>
        <div>
          <Label htmlFor="dins-name" className="mb-2 block">
            Nombre de quien recibe
          </Label>
          <Input
            id="dins-name"
            value={form.nombre}
            maxLength={150}
            onChange={(e) => set("nombre", e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="dins-phone" className="mb-2 block">
            Celular
          </Label>
          <Input
            id="dins-phone"
            inputMode="tel"
            value={form.telefono}
            maxLength={20}
            onChange={(e) => set("telefono", e.target.value)}
          />
          {agency && (
            <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">
              Con agencia debe ser un celular de Perú (9 dígitos).
            </p>
          )}
        </div>

        {!agency && (
          <>
            <div>
              <Label htmlFor="dins-district" className="mb-2 block">
                Distrito de entrega
              </Label>
              <FieldSelect
                id="dins-district"
                value={form.distrito}
                onChange={(e) => set("distrito", e.target.value)}
              >
                <option value="">Elige un distrito</option>
                {districts.map((item) => (
                  <option key={item.name} value={item.name} disabled={!item.hasCoverage}>
                    {item.name}
                    {item.hasCoverage ? "" : " (sin cobertura)"}
                  </option>
                ))}
              </FieldSelect>
              {agencyDistrict && (
                <div className="mt-2">
                  <Label htmlFor="dins-agency-doc" className="mb-2 block">
                    Documento (DNI) de quien recibe
                  </Label>
                  <Input
                    id="dins-agency-doc"
                    value={form.documento}
                    maxLength={20}
                    onChange={(e) => set("documento", e.target.value)}
                  />
                  <FieldError
                    messages={
                      form.documento.trim() ? undefined : [agencyDocumentMessage(form.distrito)]
                    }
                  />
                </div>
              )}
              {draft?.distrito && !form.distrito && (
                <FieldError
                  messages={[
                    `El distrito de la venta («${draft.distrito}») no está en la lista de Dinsides. Elígelo a mano.`,
                  ]}
                />
              )}
            </div>
            <div>
              <Label htmlFor="dins-address" className="mb-2 block">
                Dirección
              </Label>
              <Input
                id="dins-address"
                value={form.linea}
                maxLength={250}
                onChange={(e) => set("linea", e.target.value)}
              />
            </div>
          </>
        )}

        {agency && (
          <div
            className="grid gap-4 rounded-lg border border-dashed p-4 md:col-span-2 md:grid-cols-2 dark:border-slate-600"
            data-testid="dins-agency"
          >
            <p className="text-sm font-semibold md:col-span-2">Agencia Shalom de destino</p>
            <div>
              <Label htmlFor="dins-department" className="mb-2 block">
                Departamento
              </Label>
              <FieldSelect
                id="dins-department"
                value={form.departamento}
                disabled={!agencies}
                onChange={(e) => {
                  set("departamento", e.target.value);
                  set("agenciaDestino", "");
                }}
              >
                <option value="">Todos</option>
                {departments.map((department) => (
                  <option key={department} value={department}>
                    {department}
                  </option>
                ))}
              </FieldSelect>
            </div>
            <div>
              <Label htmlFor="dins-agency-select" className="mb-2 block">
                Agencia
              </Label>
              <FieldSelect
                id="dins-agency-select"
                value={form.agenciaDestino}
                disabled={!agencies}
                onChange={(e) => set("agenciaDestino", e.target.value)}
              >
                <option value="">{agencies ? "Elige una agencia" : "Cargando agencias…"}</option>
                {visibleAgencies.map((item) => (
                  <option key={item.number} value={item.number}>
                    {item.name}
                    {item.province ? ` · ${item.province}` : ""}
                  </option>
                ))}
              </FieldSelect>
              <ErrorNotice error={agenciesError} />
            </div>
            <div>
              <Label htmlFor="dins-doc-type" className="mb-2 block">
                Documento de quien recoge
              </Label>
              <FieldSelect
                id="dins-doc-type"
                value={form.tipoDocumento}
                onChange={(e) => set("tipoDocumento", e.target.value as DinsidesDocumentType)}
              >
                <option value="dni">DNI</option>
                <option value="ce">Carné de extranjería</option>
                <option value="ruc">RUC</option>
              </FieldSelect>
            </div>
            <div>
              <Label htmlFor="dins-doc" className="mb-2 block">
                Número de documento
              </Label>
              <Input
                id="dins-doc"
                value={form.documento}
                maxLength={20}
                onChange={(e) => set("documento", e.target.value)}
              />
            </div>
            <div className={form.tipoDocumento === "ruc" ? "md:col-span-2" : ""}>
              <Label htmlFor="dins-names" className="mb-2 block">
                {form.tipoDocumento === "ruc" ? "Razón social" : "Nombres"}
              </Label>
              <Input
                id="dins-names"
                value={form.nombres}
                maxLength={150}
                onChange={(e) => set("nombres", e.target.value)}
              />
            </div>
            {form.tipoDocumento !== "ruc" && (
              <div>
                <Label htmlFor="dins-last1" className="mb-2 block">
                  Apellido paterno
                </Label>
                <Input
                  id="dins-last1"
                  value={form.apellidoPaterno}
                  maxLength={60}
                  onChange={(e) => set("apellidoPaterno", e.target.value)}
                />
              </div>
            )}
            {form.tipoDocumento === "dni" && (
              <div>
                <Label htmlFor="dins-last2" className="mb-2 block">
                  Apellido materno
                </Label>
                <Input
                  id="dins-last2"
                  value={form.apellidoMaterno}
                  maxLength={60}
                  onChange={(e) => set("apellidoMaterno", e.target.value)}
                />
              </div>
            )}
            <div>
              <Label htmlFor="dins-key" className="mb-2 block">
                Clave de recojo (4 números)
              </Label>
              <Input
                id="dins-key"
                inputMode="numeric"
                autoComplete="off"
                maxLength={4}
                value={form.claveRecojo}
                onChange={(e) => set("claveRecojo", e.target.value.replace(/\D/g, "").slice(0, 4))}
                aria-invalid={!!keyProblem}
              />
              <FieldError messages={keyProblem ? [keyProblem] : undefined} />
              <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">
                Dásela al comprador. Powip no la guarda.
              </p>
            </div>
            <div>
              <Label htmlFor="dins-shalom-content" className="mb-2 block">
                Contenido para Shalom
              </Label>
              <FieldSelect
                id="dins-shalom-content"
                value={form.contenidoShalom}
                onChange={(e) => set("contenidoShalom", e.target.value)}
              >
                {SHALOM_CONTENTS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </FieldSelect>
            </div>
            <div>
              <Label htmlFor="dins-freight" className="mb-2 block">
                ¿Quién paga el flete de Shalom?
              </Label>
              <FieldSelect
                id="dins-freight"
                value={form.pagaFlete}
                onChange={(e) => set("pagaFlete", e.target.value as "comprador" | "tienda")}
              >
                <option value="comprador">El comprador, al recoger</option>
                <option value="tienda">La tienda</option>
              </FieldSelect>
            </div>
            <div>
              <Label htmlFor="dins-final" className="mb-2 block">
                Dirección del comprador en provincia (opcional)
              </Label>
              <Input
                id="dins-final"
                value={form.direccionFinal}
                maxLength={250}
                onChange={(e) => set("direccionFinal", e.target.value)}
              />
            </div>
          </div>
        )}

        <div>
          <Label htmlFor="dins-content" className="mb-2 block">
            Contenido del paquete
          </Label>
          <Input
            id="dins-content"
            value={form.contenido}
            maxLength={200}
            placeholder="Ejemplo: 2 polos"
            onChange={(e) => set("contenido", e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="dins-date" className="mb-2 block">
            Fecha de envío
          </Label>
          <Input
            id="dins-date"
            type="date"
            value={form.fechaEnvio}
            min={todayLima()}
            onChange={(e) => set("fechaEnvio", e.target.value)}
          />
          <FieldError messages={dateProblem ? [dateProblem] : undefined} />
        </div>

        {!agency && (
          <>
            <div>
              <Label htmlFor="dins-payment" className="mb-2 block">
                ¿Se cobra al entregar?
              </Label>
              <FieldSelect
                id="dins-payment"
                value={form.metodoCobro}
                onChange={(e) => set("metodoCobro", e.target.value as DinsidesPaymentMethod)}
              >
                <option value="no_cobrar">No, ya está pagado</option>
                {account.paymentMethods
                  .filter((option) => option.value !== "no_cobrar")
                  .map((option) => (
                    <option key={option.value} value={option.value}>
                      Sí, con{" "}
                      {(DINSIDES_PAYMENT_LABELS[option.value] ?? option.label).toLowerCase()}
                    </option>
                  ))}
              </FieldSelect>
              <FieldError
                messages={agencyCharge ? [agencyChargeMessage(form.distrito)] : undefined}
              />
            </div>
            {charges && (
              <div>
                <Label htmlFor="dins-amount" className="mb-2 block">
                  Monto a cobrar (S/)
                </Label>
                <Input
                  id="dins-amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  inputMode="decimal"
                  value={form.montoCobro}
                  onChange={(e) => set("montoCobro", e.target.value)}
                />
                <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">
                  Es el total que paga el cliente al recibir.
                </p>
              </div>
            )}
          </>
        )}

        {brandInfo && brandInfo.pickupAddresses.length > 0 && (
          <div>
            <Label htmlFor="dins-pickup" className="mb-2 block">
              Dónde recoge Dinsides
            </Label>
            <FieldSelect
              id="dins-pickup"
              value={form.recojoDireccion}
              onChange={(e) => set("recojoDireccion", e.target.value)}
            >
              <option value="">La predeterminada de Dinsides</option>
              {brandInfo.pickupAddresses.map((address) => (
                <option key={address.alias} value={address.alias} disabled={!address.hasCoverage}>
                  {address.name}
                  {address.detail ? ` · ${address.detail}` : ""}
                  {address.hasCoverage ? "" : " (sin cobertura)"}
                </option>
              ))}
            </FieldSelect>
            <FieldError messages={pickupIssue ? [pickupIssue] : undefined} />
          </div>
        )}
        {brandInfo && brandInfo.shifts.length > 0 && (
          <div>
            <Label htmlFor="dins-shift" className="mb-2 block">
              Turno de recojo
            </Label>
            <FieldSelect
              id="dins-shift"
              value={form.recojoTurno}
              onChange={(e) => set("recojoTurno", e.target.value)}
            >
              <option value="">El que asigne Dinsides</option>
              {brandInfo.shifts.map((shift) => (
                <option key={shift.value} value={shift.value}>
                  {shift.label}
                </option>
              ))}
            </FieldSelect>
          </div>
        )}

        {!draft?.orderId && (
          <div>
            <Label htmlFor="dins-reference" className="mb-2 block">
              Número de pedido en tu tienda (opcional)
            </Label>
            <Input
              id="dins-reference"
              value={form.referenciaExterna}
              maxLength={80}
              onChange={(e) => set("referenciaExterna", e.target.value)}
            />
          </div>
        )}
        <div className="md:col-span-2">
          <Label htmlFor="dins-notes" className="mb-2 block">
            Indicaciones para el repartidor (opcional)
          </Label>
          <Textarea
            id="dins-notes"
            value={form.observaciones}
            maxLength={200}
            onChange={(e) => set("observaciones", e.target.value)}
          />
        </div>

        <div className="space-y-3 md:col-span-2">
          <ErrorNotice error={error} />
          <DinsidesFieldErrors error={error} />
          {error?.existingTrackingCode && (
            <p className="text-sm text-gray-600 dark:text-slate-300">
              {error.code === "ENVIO_DUPLICADO"
                ? "El otro envío es"
                : "Ese pedido ya tiene el envío"}{" "}
              <b>{error.existingTrackingCode}</b>.
            </p>
          )}
          {error?.code === "ENVIO_DUPLICADO" && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy !== null}
              onClick={() => {
                allowDuplicate.current = true;
                void handleReview();
              }}
              data-testid="dins-allow-duplicate"
            >
              No es el mismo, revisar y registrar igual
            </Button>
          )}

          {review && (
            <div
              className="rounded-lg bg-primary/5 px-4 py-3 text-sm dark:bg-primary/15"
              data-testid="dins-review"
            >
              <p className="font-semibold text-primary">
                El envío está correcto. Aún no se registró.
              </p>
              <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 md:grid-cols-4">
                <dt className="text-gray-500 dark:text-slate-400">Fecha de envío</dt>
                <dd>
                  {formatDay(
                    typeof review.fecha_envio === "string" ? review.fecha_envio : form.fechaEnvio,
                  )}
                  {shiftLabel(review.turno) ? ` ${shiftLabel(review.turno)}` : ""}
                </dd>
                <dt className="text-gray-500 dark:text-slate-400">Cobro al entregar</dt>
                <dd>{charges ? formatSoles(form.montoCobro) : "No se cobra"}</dd>
                <dt className="font-semibold">Precio de Dinsides</dt>
                <dd className="font-semibold text-primary" data-testid="dins-review-price">
                  {formatSoles(price)}
                </dd>
              </dl>
              <ShipmentNotices data={review} />
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            {review ? (
              <>
                <Button type="button" onClick={handleCreate} disabled={busy !== null}>
                  {busy === "create" ? "Registrando…" : "Registrar envío"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setReview(null)}
                  disabled={busy !== null}
                >
                  Cambiar datos
                </Button>
              </>
            ) : (
              <Button type="submit" disabled={!complete || busy !== null}>
                {busy === "review" ? "Revisando…" : "Revisar envío"}
              </Button>
            )}
          </div>
        </div>
      </form>
    </>
  );

  if (bare) return body;
  return (
    <Card>
      <CardTitle
        title="Registrar un envío"
        hint="Primero lo revisamos con Dinsides. Si todo está bien, lo registras y te damos el código."
      />
      {body}
    </Card>
  );
}
