import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import AgenteChat from "../AgenteChat";
import AgenteCostoAviso from "../AgenteCostoAviso";

const mockPush = jest.fn();
const mockApi = {
  getAgenteAcceso: jest.fn(),
  aceptarPrivacidad: jest.fn(),
  enviarMensaje: jest.fn(),
  confirmarAccion: jest.fn(),
  cancelarAccion: jest.fn(),
  getAgenteUso: jest.fn(),
};
const RESPUESTA = {
  conversacionId: "conv-1",
  texto: "Aquí va tu reporte.",
  navegar: null,
  accion: null,
  reporte: null,
  sugerencias: [],
};
const ACCION = {
  id: "acc-1",
  nuevoEstado: "PREPARADO",
  etiquetaEstado: "Preparado",
  pedidos: [{ codigo: "ORD-1", estado: "Pendiente", cliente: "Ana" }],
  excluidos: [],
  expiraEn: "2026-12-07T12:00:00Z",
};
const ACCESO = { permitido: true, privacidadAceptada: true, listo: true };

async function abrirYPreguntar(pregunta = "reporte de hoy") {
  fireEvent.click(await screen.findByRole("button", { name: "Abrir Pau" }));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: pregunta } });
  fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
}

jest.mock("../agenteApi", () => ({
  AGENTE_URL: "http://agente.test",
  getAgenteAcceso: (...a: unknown[]) => mockApi.getAgenteAcceso(...a),
  aceptarPrivacidad: (...a: unknown[]) => mockApi.aceptarPrivacidad(...a),
  enviarMensaje: (...a: unknown[]) => mockApi.enviarMensaje(...a),
  confirmarAccion: (...a: unknown[]) => mockApi.confirmarAccion(...a),
  cancelarAccion: (...a: unknown[]) => mockApi.cancelarAccion(...a),
  getAgenteUso: (...a: unknown[]) => mockApi.getAgenteUso(...a),
  mensajeDeError: () => "error de prueba",
  errorPideClave: (e: unknown) => (e as { pideClave?: boolean })?.pideClave === true,
  errorPideChatNuevo: (e: unknown) => (e as { pideChatNuevo?: boolean })?.pideChatNuevo === true,
  RUTA_CLAVE_AGENTE: "/configuracion/pau-principal",
}));

jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    auth: {
      accessToken: "token",
      user: { id: "u1", email: "dueno@tienda.test", name: "Ana", surname: "Pérez" },
      company: { id: "c1", name: "Tienda Demo", stores: [{ id: "s2" }, { id: "s1" }] },
    },
  }),
}));

jest.mock("next/navigation", () => ({
  usePathname: () => "/panel-control",
  useRouter: () => ({ push: mockPush }),
}));

function conQuery(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

beforeEach(() => {
  jest.clearAllMocks();
  Element.prototype.scrollTo = jest.fn();
  // La conversación se guarda en la pestaña: cada prueba empieza limpia.
  sessionStorage.clear();
});

describe("AgenteChat", () => {
  it("no muestra nada si ms-agente dice que el usuario no tiene acceso", async () => {
    mockApi.getAgenteAcceso.mockResolvedValue({ permitido: false });
    conQuery(<AgenteChat />);
    await waitFor(() => expect(mockApi.getAgenteAcceso).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "Abrir Pau" })).not.toBeInTheDocument();
  });

  it("se presenta como Pau, agente IA de Powip", async () => {
    mockApi.getAgenteAcceso.mockResolvedValue({ permitido: true, privacidadAceptada: true, listo: true });
    conQuery(<AgenteChat />);
    fireEvent.click(await screen.findByRole("button", { name: "Abrir Pau" }));
    expect(screen.getByText(/^Hola, soy Pau, agente IA de Powip\./)).toBeInTheDocument();
    expect(screen.queryByText(/Agente de IA/)).not.toBeInTheDocument();
  });

  it("sin clave de IA avisa, deja preguntar (modo básico) y lleva al apartado", async () => {
    mockApi.getAgenteAcceso.mockResolvedValue({ permitido: true, privacidadAceptada: true, listo: false });
    conQuery(<AgenteChat />);
    fireEvent.click(await screen.findByRole("button", { name: "Abrir Pau" }));
    expect(screen.getByText(/^Falta la clave de IA\./)).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: /Poner la clave de IA/ }));
    expect(mockPush).toHaveBeenCalledWith("/configuracion/pau-principal");
  });

  it("si el proveedor rechaza la clave o falta el modelo, el error trae botón al apartado de la clave", async () => {
    mockApi.getAgenteAcceso.mockResolvedValue({ permitido: true, privacidadAceptada: true, listo: true });
    mockApi.enviarMensaje.mockRejectedValue({ pideClave: true });
    conQuery(<AgenteChat />);
    fireEvent.click(await screen.findByRole("button", { name: "Abrir Pau" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "hola" } });
    fireEvent.click(screen.getByRole("button", { name: /Enviar/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Ir a Clave API del agente Pau principal/ }));
    expect(mockPush).toHaveBeenCalledWith("/configuracion/pau-principal");
  });

  it("después de un error el chat sigue usable y la pregunta vuelve a la caja", async () => {
    mockApi.getAgenteAcceso.mockResolvedValue({ permitido: true, privacidadAceptada: true, listo: true });
    mockApi.enviarMensaje
      .mockRejectedValueOnce(new Error("falló"))
      .mockResolvedValueOnce({ conversacionId: "c1", texto: "Aquí va tu reporte.", navegar: null, accion: null, reporte: null, sugerencias: [] });
    conQuery(<AgenteChat />);
    fireEvent.click(await screen.findByRole("button", { name: "Abrir Pau" }));
    const caja = screen.getByRole("textbox");
    fireEvent.change(caja, { target: { value: "reporte semanal de Livii" } });
    fireEvent.click(screen.getByRole("button", { name: /Enviar/ }));
    expect(await screen.findByText("error de prueba")).toBeInTheDocument();
    expect(caja).toHaveValue("reporte semanal de Livii");
    fireEvent.click(screen.getByRole("button", { name: /Enviar/ }));
    expect(await screen.findByText("Aquí va tu reporte.")).toBeInTheDocument();
    expect(mockApi.enviarMensaje).toHaveBeenCalledTimes(2);
    expect(caja).toHaveValue("");
  });

  it("muestra el aviso del límite diario de créditos debajo de la respuesta", async () => {
    mockApi.getAgenteAcceso.mockResolvedValue({ permitido: true, privacidadAceptada: true, listo: true });
    mockApi.enviarMensaje.mockResolvedValue({
      conversacionId: "c1",
      texto: "Aquí va tu reporte.",
      navegar: null,
      accion: null,
      reporte: null,
      sugerencias: [],
      aviso: "Ojo: llevas el 80 % del límite de hoy. Al llegar al 100 % Pau seguirá sin IA hasta mañana.",
    });
    conQuery(<AgenteChat />);
    fireEvent.click(await screen.findByRole("button", { name: "Abrir Pau" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "reporte de hoy" } });
    fireEvent.click(screen.getByRole("button", { name: /Enviar/ }));
    expect(await screen.findByText("Aquí va tu reporte.")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("llevas el 80 % del límite de hoy");
  });

  it("pide aceptar el aviso de privacidad la primera vez", async () => {
    mockApi.getAgenteAcceso.mockResolvedValue({
      permitido: true,
      privacidadAceptada: false,
      avisoPrivacidad:
        "Tus preguntas y los datos que consulta se envían a Anthropic para responder.",
      listo: true,
    });
    mockApi.aceptarPrivacidad.mockResolvedValue(undefined);
    conQuery(<AgenteChat />);
    fireEvent.click(await screen.findByRole("button", { name: "Abrir Pau" }));
    expect(screen.getByText(/se envían a Anthropic/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Entendido/ }));
    expect(await screen.findByLabelText("Escribe tu pregunta")).toBeInTheDocument();
    expect(mockApi.aceptarPrivacidad).toHaveBeenCalledTimes(1);
  });

  it("navega, propone un cambio y solo lo ejecuta al confirmar", async () => {
    mockApi.getAgenteAcceso.mockResolvedValue({
      permitido: true,
      privacidadAceptada: true,
      listo: true,
    });
    mockApi.enviarMensaje.mockResolvedValue({
      conversacionId: "conv-1",
      texto: "Encontré 2 pedidos. ¿Los paso a Preparado?",
      navegar: { ruta: "/ventas", nombre: "Ventas" },
      accion: {
        id: "acc-1",
        nuevoEstado: "PREPARADO",
        etiquetaEstado: "Preparado",
        pedidos: [
          { codigo: "ORD-1", estado: "Pendiente", cliente: "Ana" },
          { codigo: "ORD-2", estado: "Pendiente", cliente: "Luis" },
        ],
        excluidos: [{ codigo: "ORD-3", motivo: "Ya está en Preparado" }],
        expiraEn: "2026-12-07T12:00:00Z",
      },
      reporte: null,
      sugerencias: [],
    });
    mockApi.confirmarAccion.mockResolvedValue({
      actualizados: ["ORD-1", "ORD-2"],
      omitidos: [],
      mensaje: "2 pedidos pasaron a Preparado.",
    });
    conQuery(<AgenteChat />);
    fireEvent.click(await screen.findByRole("button", { name: "Abrir Pau" }));
    fireEvent.change(screen.getByLabelText("Escribe tu pregunta"), {
      target: { value: "sube a Preparado los 2 pedidos de la última hora" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));

    expect(
      await screen.findByText("Encontré 2 pedidos. ¿Los paso a Preparado?"),
    ).toBeInTheDocument();
    expect(mockApi.enviarMensaje).toHaveBeenCalledWith(
      expect.objectContaining({
        texto: "sube a Preparado los 2 pedidos de la última hora",
        storeIds: ["s1", "s2"],
        pantalla: "/panel-control",
        historial: [],
      }),
    );
    expect(mockPush).toHaveBeenCalledWith("/ventas");
    expect(screen.getByText("ORD-3: Ya está en Preparado")).toBeInTheDocument();
    expect(mockApi.confirmarAccion).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByText("2 pedidos pasaron a Preparado.")).toBeInTheDocument();
    expect(mockApi.confirmarAccion).toHaveBeenCalledWith("acc-1");
  });

  it("muestra el reporte de falla con el botón para enviarlo a soporte por WhatsApp", async () => {
    mockApi.getAgenteAcceso.mockResolvedValue({
      permitido: true,
      privacidadAceptada: true,
      listo: true,
    });
    mockApi.enviarMensaje.mockResolvedValue({
      conversacionId: "conv-2",
      texto: "Guardé el reporte. Falta enviarlo a soporte con el botón.",
      navegar: null,
      accion: null,
      reporte: {
        numero: "R-ABC123",
        centroAyudaUrl: "https://ayuda.test",
        resumen: "No carga la lista de pedidos.",
        pantalla: "/ventas",
        urgente: false,
      },
      sugerencias: ["¿Qué más puedes hacer?"],
    });
    conQuery(<AgenteChat />);
    fireEvent.click(await screen.findByRole("button", { name: "Abrir Pau" }));
    fireEvent.click(screen.getByRole("button", { name: "¿Cómo registro una venta?" }));
    expect(await screen.findByText("Reporte R-ABC123")).toBeInTheDocument();
    expect(screen.getByText(/soporte aún no lo recibe/)).toBeInTheDocument();
    expect(screen.queryByText(/Quedó registrado para el equipo/)).not.toBeInTheDocument();

    const whatsapp = screen.getByRole("link", { name: "Enviar a soporte por WhatsApp" });
    expect(whatsapp).toHaveAttribute("target", "_blank");
    expect(whatsapp).toHaveAttribute("rel", "noopener noreferrer");
    const href = whatsapp.getAttribute("href") ?? "";
    expect(href.startsWith("https://wa.me/51923101193?text=")).toBe(true);
    const texto = new URL(href).searchParams.get("text");
    expect(texto).toContain("Reporte: R-ABC123");
    expect(texto).toContain("Empresa: Tienda Demo");
    expect(texto).toContain("Usuario: Ana Pérez (dueno@tienda.test)");
    expect(texto).toContain("Pantalla: /ventas");
    expect(texto).toContain("Qué falló: No carga la lista de pedidos.");

    expect(screen.getByRole("link", { name: /Centro de Ayuda/ })).toHaveAttribute(
      "href",
      "https://ayuda.test",
    );
    expect(screen.getByRole("button", { name: "¿Qué más puedes hacer?" })).toBeInTheDocument();
  });

  it("tras una recarga pedida por el agente, conserva la conversación y le escribe solo", async () => {
    mockApi.getAgenteAcceso.mockResolvedValue({
      permitido: true,
      privacidadAceptada: true,
      listo: true,
    });
    sessionStorage.setItem(
      "powip-agente-chat:u1:c1",
      JSON.stringify({
        mensajes: [
          { id: "a", rol: "usuario", texto: "No puedo imprimir la guía" },
          { id: "b", rol: "agente", texto: "Recargo la página y reviso." },
        ],
        conversacionId: "conv-9",
        abierto: true,
        automaticos: 1,
        recargaPendienteEn: Date.now(),
      }),
    );
    mockApi.enviarMensaje.mockResolvedValue({
      conversacionId: "conv-9",
      texto: "Revisé ORD-7: la guía carga bien ahora.",
      navegar: null,
      accion: null,
      reporte: null,
      sugerencias: [],
    });
    conQuery(<AgenteChat />);
    expect(await screen.findByText("No puedo imprimir la guía")).toBeInTheDocument();
    expect(
      await screen.findByText("Revisé ORD-7: la guía carga bien ahora.", undefined, {
        timeout: 5000,
      }),
    ).toBeInTheDocument();
    expect(mockApi.enviarMensaje).toHaveBeenCalledTimes(1);
    expect(mockApi.enviarMensaje).toHaveBeenCalledWith(
      expect.objectContaining({
        texto: "Listo, la página ya se recargó. Sigue revisando.",
        trasRecarga: true,
        conversacionId: "conv-9",
        historial: [
          { rol: "usuario", texto: "No puedo imprimir la guía" },
          { rol: "agente", texto: "Recargo la página y reviso." },
        ],
        contexto: expect.objectContaining({ errores: expect.any(Array) }),
      }),
    );
    // La marca de recarga se borra: otra recarga manual no vuelve a escribir solo.
    const guardado = JSON.parse(sessionStorage.getItem("powip-agente-chat:u1:c1") ?? "{}");
    expect(guardado.recargaPendienteEn).toBeUndefined();
  });

  it("si el agente abre una pantalla para seguir revisando, le escribe solo una vez cargada", async () => {
    mockApi.getAgenteAcceso.mockResolvedValue({
      permitido: true,
      privacidadAceptada: true,
      listo: true,
    });
    mockApi.enviarMensaje
      .mockResolvedValueOnce({
        conversacionId: "conv-3",
        texto: "Abro Guías para revisar.",
        navegar: { ruta: "/operaciones/guias", nombre: "Guías", seguir: true },
        accion: null,
        reporte: null,
        sugerencias: [],
      })
      .mockResolvedValueOnce({
        conversacionId: "conv-3",
        texto: "La guía GE-1 carga bien.",
        navegar: null,
        accion: null,
        reporte: null,
        sugerencias: [],
      });
    conQuery(<AgenteChat />);
    fireEvent.click(await screen.findByRole("button", { name: "Abrir Pau" }));
    fireEvent.change(screen.getByLabelText("Escribe tu pregunta"), {
      target: { value: "No puedo imprimir la guía" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    expect(await screen.findByText("Abro Guías para revisar.")).toBeInTheDocument();
    expect(mockPush).toHaveBeenCalledWith("/operaciones/guias");
    expect(
      await screen.findByText("La guía GE-1 carga bien.", undefined, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(mockApi.enviarMensaje).toHaveBeenLastCalledWith(
      expect.objectContaining({ texto: "Ya estoy en Guías. Sigue revisando." }),
    );
  });
});

describe("AgenteChat · Nuevo chat", () => {
  beforeEach(() => {
    mockApi.cancelarAccion.mockResolvedValue(undefined);
  });

  it("no aparece mientras no hay mensajes", async () => {
    mockApi.getAgenteAcceso.mockResolvedValue(ACCESO);
    conQuery(<AgenteChat />);
    fireEvent.click(await screen.findByRole("button", { name: "Abrir Pau" }));
    expect(screen.queryByRole("button", { name: "Nuevo chat" })).not.toBeInTheDocument();
  });

  it("vacía mensajes, conversación, automáticos, recarga pendiente y lo guardado", async () => {
    mockApi.getAgenteAcceso.mockResolvedValue(ACCESO);
    sessionStorage.setItem(
      "powip-agente-chat:u1:c1",
      JSON.stringify({
        mensajes: [
          { id: "a", rol: "usuario", texto: "No puedo imprimir la guía" },
          { id: "b", rol: "agente", texto: "Recargo la página y reviso." },
        ],
        conversacionId: "conv-9",
        abierto: true,
        automaticos: 2,
        // Vencida: no escribe sola al montar, pero el dato viejo no debe sobrevivir.
        recargaPendienteEn: Date.now() - 10 * 60_000,
      }),
    );
    mockApi.enviarMensaje.mockResolvedValue({ ...RESPUESTA, conversacionId: "conv-nueva" });
    conQuery(<AgenteChat />);
    expect(await screen.findByText("No puedo imprimir la guía")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Nuevo chat" }));

    expect(screen.queryByText("No puedo imprimir la guía")).not.toBeInTheDocument();
    expect(screen.queryByText("Recargo la página y reviso.")).not.toBeInTheDocument();
    expect(screen.getByText(/^Hola, soy Pau, agente IA de Powip\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Nuevo chat" })).not.toBeInTheDocument();
    const guardado = JSON.parse(sessionStorage.getItem("powip-agente-chat:u1:c1") ?? "{}");
    expect(guardado.mensajes).toEqual([]);
    expect(guardado.conversacionId).toBeUndefined();
    expect(guardado.recargaPendienteEn).toBeUndefined();
    expect(guardado.automaticos).toBe(0);

    // La siguiente pregunta no arrastra el historial ni la conversación anterior.
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "hola de nuevo" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    expect(await screen.findByText("Aquí va tu reporte.")).toBeInTheDocument();
    const enviado = mockApi.enviarMensaje.mock.calls[0][0];
    expect(enviado.historial).toEqual([]);
    expect(enviado.conversacionId).toBeUndefined();
  });

  it("queda deshabilitado mientras Pau está respondiendo", async () => {
    mockApi.getAgenteAcceso.mockResolvedValue(ACCESO);
    mockApi.enviarMensaje.mockResolvedValueOnce(RESPUESTA);
    conQuery(<AgenteChat />);
    await abrirYPreguntar();
    expect(await screen.findByText("Aquí va tu reporte.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nuevo chat" })).toBeEnabled();

    let resolver: (v: unknown) => void = () => undefined;
    mockApi.enviarMensaje.mockReturnValueOnce(new Promise((r) => { resolver = r; }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "otra" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Nuevo chat" })).toBeDisabled());
    fireEvent.click(screen.getByRole("button", { name: "Nuevo chat" }));
    expect(screen.getByText("Aquí va tu reporte.")).toBeInTheDocument();
    resolver(RESPUESTA);
    await waitFor(() => expect(screen.getByRole("button", { name: "Nuevo chat" })).toBeEnabled());
  });

  it("una acción pendiente se cancela y no se puede confirmar desde el chat nuevo", async () => {
    mockApi.getAgenteAcceso.mockResolvedValue(ACCESO);
    mockApi.enviarMensaje.mockResolvedValue({ ...RESPUESTA, texto: "¿Los paso a Preparado?", accion: ACCION });
    conQuery(<AgenteChat />);
    await abrirYPreguntar("sube ORD-1 a Preparado");
    expect(await screen.findByText("¿Los paso a Preparado?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirmar" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Nuevo chat" }));

    expect(screen.queryByRole("button", { name: "Confirmar" })).not.toBeInTheDocument();
    expect(screen.queryByTestId("agente-accion")).not.toBeInTheDocument();
    expect(mockApi.cancelarAccion).toHaveBeenCalledWith("acc-1");
    expect(mockApi.confirmarAccion).not.toHaveBeenCalled();
  });

  it("no se puede vaciar mientras una acción se está confirmando", async () => {
    mockApi.getAgenteAcceso.mockResolvedValue(ACCESO);
    mockApi.enviarMensaje.mockResolvedValue({ ...RESPUESTA, texto: "¿Los paso a Preparado?", accion: ACCION });
    let resolver: (v: unknown) => void = () => undefined;
    mockApi.confirmarAccion.mockReturnValue(new Promise((r) => { resolver = r; }));
    conQuery(<AgenteChat />);
    await abrirYPreguntar("sube ORD-1 a Preparado");
    fireEvent.click(await screen.findByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Nuevo chat" })).toBeDisabled());
    expect(mockApi.cancelarAccion).not.toHaveBeenCalled();
    resolver({ actualizados: ["ORD-1"], omitidos: [], mensaje: "1 pedido pasó a Preparado." });
    expect(await screen.findByText("1 pedido pasó a Preparado.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nuevo chat" })).toBeEnabled();
  });

  it("con «conversación demasiado larga» la burbuja de error trae el botón y conserva la pregunta", async () => {
    mockApi.getAgenteAcceso.mockResolvedValue(ACCESO);
    mockApi.enviarMensaje.mockRejectedValueOnce({ pideChatNuevo: true });
    conQuery(<AgenteChat />);
    await abrirYPreguntar("sigue con el reporte");
    expect(await screen.findByText("error de prueba")).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toHaveValue("sigue con el reporte");

    fireEvent.click(screen.getByRole("button", { name: "Empezar un chat nuevo" }));

    expect(screen.queryByText("error de prueba")).not.toBeInTheDocument();
    expect(screen.queryByText("sigue con el reporte", { selector: "p" })).not.toBeInTheDocument();
    // La pregunta que falló queda en la caja para volver a enviarla en el chat nuevo.
    expect(screen.getByRole("textbox")).toHaveValue("sigue con el reporte");
    mockApi.enviarMensaje.mockResolvedValueOnce(RESPUESTA);
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    expect(await screen.findByText("Aquí va tu reporte.")).toBeInTheDocument();
    expect(mockApi.enviarMensaje.mock.calls[1][0].historial).toEqual([]);
  });

  it("otros errores no ofrecen el botón de la burbuja", async () => {
    mockApi.getAgenteAcceso.mockResolvedValue(ACCESO);
    mockApi.enviarMensaje.mockRejectedValueOnce(new Error("falló"));
    conQuery(<AgenteChat />);
    await abrirYPreguntar();
    expect(await screen.findByText("error de prueba")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Empezar un chat nuevo" })).not.toBeInTheDocument();
  });

  it("el seguimiento automático programado antes del chat nuevo ya no se envía", async () => {
    mockApi.getAgenteAcceso.mockResolvedValue(ACCESO);
    mockApi.enviarMensaje.mockResolvedValueOnce({
      ...RESPUESTA,
      texto: "Abro Guías para revisar.",
      navegar: { ruta: "/operaciones/guias", nombre: "Guías", seguir: true },
    });
    conQuery(<AgenteChat />);
    await abrirYPreguntar("No puedo imprimir la guía");
    expect(await screen.findByText("Abro Guías para revisar.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Nuevo chat" }));
    await new Promise((r) => setTimeout(r, 3_000));
    expect(mockApi.enviarMensaje).toHaveBeenCalledTimes(1);
  }, 10_000);
});

describe("AgenteCostoAviso", () => {
  it("muestra el costo aproximado y el uso del mes solo a quien tiene el agente", async () => {
    mockApi.getAgenteAcceso.mockResolvedValue({
      permitido: true,
      privacidadAceptada: true,
      listo: true,
    });
    mockApi.getAgenteUso.mockResolvedValue({
      desde: "2026-12-01T05:00:00.000Z",
      preguntasMes: 3,
      costoMesUsd: 0.0123,
      costoEstimadoUsd: { simple: 0.002, compleja: 0.08 },
    });
    conQuery(<AgenteCostoAviso />);
    expect(await screen.findByText(/tiene costo por uso/)).toBeInTheDocument();
    expect(await screen.findByText("Este mes: 3 preguntas · US$ 0.0123")).toBeInTheDocument();
  });

  it("no se ve sin acceso", async () => {
    mockApi.getAgenteAcceso.mockResolvedValue({ permitido: false });
    conQuery(<AgenteCostoAviso />);
    await waitFor(() => expect(mockApi.getAgenteAcceso).toHaveBeenCalled());
    expect(screen.queryByTestId("agente-costo-aviso")).not.toBeInTheDocument();
    expect(mockApi.getAgenteUso).not.toHaveBeenCalled();
  });
});
