import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { toast } from "sonner";
import QueueBar, { activeQueue, queueLockedMessage } from "@/components/ventas-chat/QueueBar";
import { toggleQueue, toggleStore } from "@/components/ventas-chat/EquipoColasView";
import { storeColor } from "@/types/crmQueues";

jest.mock("sonner", () => ({ toast: { info: jest.fn(), error: jest.fn(), success: jest.fn() } }));

const stores = [
  { id: "s1", name: "KUNCA" },
  { id: "s2", name: "LIVII" },
] as never[];

describe("QueueBar", () => {
  beforeEach(() => jest.clearAllMocks());

  it("pinta las 4 colas con contador y candado en las que no tiene permiso", () => {
    const onQueue = jest.fn();
    render(
      <QueueBar
        queues={[
          { queue: "venta", name: "Ventas", hint: "", count: 7 },
          { queue: "rescate", name: "Rescate", hint: "", count: 2 },
        ]}
        queue="venta"
        onQueueChange={onQueue}
        stores={[]}
        storeCounts={[]}
      />,
    );
    expect(screen.getByTestId("queue-venta")).toHaveTextContent("Ventas");
    expect(screen.getByTestId("queue-venta")).toHaveTextContent("7");
    expect(screen.getByTestId("queue-venta")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("queue-rescate")).toHaveTextContent("2");
    expect(screen.getByTestId("queue-cod")).toHaveAttribute("aria-disabled", "true");
    expect(within(screen.getByTestId("queue-cod")).getByLabelText("Sin permiso")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("queue-rescate"));
    expect(onQueue).toHaveBeenCalledWith("rescate");

    fireEvent.click(screen.getByTestId("queue-cod"));
    expect(onQueue).toHaveBeenCalledTimes(1);
    expect(toast.info).toHaveBeenCalledWith(queueLockedMessage("cod"));
    expect(queueLockedMessage("cod")).toBe(
      "Tu usuario no tiene permiso para la cola «Confirmación COD». Lo da el administrador en Equipo y colas.",
    );
  });

  it("muestra pestañas de tienda con su contador y el total en «Todas»", () => {
    const onStore = jest.fn();
    render(
      <QueueBar
        queues={[{ queue: "venta", name: "Ventas", hint: "", count: 5 }]}
        queue="venta"
        onQueueChange={jest.fn()}
        stores={stores}
        storeCounts={[
          { storeId: "s1", count: 3 },
          { storeId: "s2", count: 2 },
        ]}
        storeId=""
        onStoreChange={onStore}
      />,
    );
    const tabs = screen.getAllByTestId("store-tab");
    expect(tabs.map((t) => t.textContent)).toEqual(["Todas5", "KUNCA3", "LIVII2"]);
    expect(tabs[0]).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(tabs[2]);
    expect(onStore).toHaveBeenCalledWith("s2");
  });

  it("sin cambio de tienda no pinta pestañas", () => {
    render(
      <QueueBar
        queues={[]}
        queue="venta"
        onQueueChange={jest.fn()}
        stores={stores}
        storeCounts={[]}
      />,
    );
    expect(screen.queryAllByTestId("store-tab")).toHaveLength(0);
  });
});

describe("activeQueue", () => {
  const q = (queue: "venta" | "rescate" | "atencion" | "cod") => ({ queue, name: "", hint: "", count: 0 });
  it("sin colas activas no filtra", () => {
    expect(activeQueue(undefined, "venta")).toBeUndefined();
    expect(activeQueue({ queuesEnabled: false, queues: [q("venta")] }, "venta")).toBeUndefined();
    expect(activeQueue({ queuesEnabled: true, queues: [] }, "venta")).toBeUndefined();
  });
  it("respeta la elegida si tiene permiso y si no toma la primera", () => {
    expect(activeQueue({ queuesEnabled: true, queues: [q("venta"), q("rescate")] }, "rescate")).toBe("rescate");
    expect(activeQueue({ queuesEnabled: true, queues: [q("atencion"), q("cod")] }, "venta")).toBe("atencion");
  });
});

describe("Equipo y colas: marcar tiendas y colas", () => {
  const all = ["s1", "s2", "s3"];
  it("todas marcadas equivale a sin límite", () => {
    expect(toggleStore(["s1", "s2"], all, "s3", true)).toEqual([]);
    expect(toggleStore([], all, "s2", false)).toEqual(["s1", "s3"]);
  });
  it("no deja a una persona sin tiendas", () => {
    expect(toggleStore(["s1"], all, "s1", false)).toBeNull();
  });
  it("ordena las colas y no deja la lista vacía", () => {
    expect(toggleQueue(["cod"], "venta", true)).toEqual(["venta", "cod"]);
    expect(toggleQueue(["venta", "rescate"], "venta", false)).toEqual(["rescate"]);
    expect(toggleQueue(["venta"], "venta", false)).toBeNull();
  });
});

describe("storeColor", () => {
  it("usa el color fijo de las tiendas conocidas y gris sin nombre", () => {
    expect(storeColor("KUNCA")).toBe("#B45309");
    expect(storeColor("livii")).toBe(storeColor("LIVII"));
    expect(storeColor("")).toMatch(/^#/);
  });
});
