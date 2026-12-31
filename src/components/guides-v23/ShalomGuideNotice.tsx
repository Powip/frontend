interface ShalomGuideNoticeProps {
  guideNumber?: string | null;
  /** Pedidos que se ven en la ventana. */
  toRegister: number;
  /** Pedidos de la guía que ya tienen guía de Shalom vigente. */
  withGuide: number;
  /** Pendientes de la guía que no se marcaron al abrir. */
  stillPending: number;
}

/** FEAT-43 T1 — de qué guía de salida son los pedidos de «Enviar a Shalom Pro» y cuántos quedan fuera de la ventana. */
export function ShalomGuideNotice({ guideNumber, toRegister, withGuide, stillPending }: ShalomGuideNoticeProps) {
  return (
    <div
      data-testid="shalom-guide-notice"
      className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
    >
      <p className="font-bold">
        {guideNumber ? `${guideNumber}: ` : ""}
        {toRegister} {toRegister === 1 ? "pedido" : "pedidos"} por registrar.
      </p>
      <p className="mt-1">
        El registro en Shalom dura 24 horas. Registra solo lo que va a ingresar a la agencia en ese tiempo.
      </p>
      {(withGuide > 0 || stillPending > 0) && (
        <p className="mt-1">
          {withGuide > 0 &&
            (withGuide === 1
              ? "1 ya tiene guía vigente y no aparece aquí."
              : `${withGuide} ya tienen guía vigente y no aparecen aquí.`)}
          {withGuide > 0 && stillPending > 0 && " "}
          {stillPending > 0 &&
            (stillPending === 1 ? "Otro sigue pendiente en la guía." : `Otros ${stillPending} siguen pendientes en la guía.`)}
        </p>
      )}
    </div>
  );
}
