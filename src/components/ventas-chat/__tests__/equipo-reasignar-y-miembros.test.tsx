import React from "react";
import { fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "sonner";
import { BoardWaiting } from "@/components/ventas-chat/EquipoBoard";
import { useTeamMembers } from "@/hooks/useCrmTeam";
import * as teamService from "@/services/crmTeamService";
import type { TeamBoard, TeamBoardMember } from "@/types/crmBlockD";

let access = { isSupervisor: true };
jest.mock("@/hooks/useCrmMe", () => ({ useCrmMe: () => access }));
jest.mock("@/hooks/useCrmPeople", () => ({ usePersonLabel: () => (_id: string, name: string) => name }));
jest.mock("@/lib/axiosAuth", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), delete: jest.fn() },
}));
jest.mock("sonner", () => ({ toast: { error: jest.fn(), success: jest.fn() } }));
jest.mock("@/services/crmTeamService", () => ({
  ...jest.requireActual("@/services/crmTeamService"),
  listTeamMembers: jest.fn(),
  reassignConversation: jest.fn(),
}));
const team = teamService as jest.Mocked<typeof teamService>;

const wrap = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const Wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  return Wrapper;
};

const seller = (userId: string, userName: string, openChats: number): TeamBoardMember =>
  ({ userId, userName, online: true, storeIds: [], inRotation: true, openChats } as TeamBoardMember);

const board = {
  storeId: null,
  slaMinutes: 10,
  dailyGoal: 0,
  kpis: { chatsToday: 0, storesToday: 0, sellers: 2, avgFirstResponseMinutes: null, lostToday: 0, deliveredMonth: 0 },
  waiting: [
    { conversationId: "c1", contactName: "Rosa", storeId: null, assignedUserId: "a", assignedUserName: "Ana", waitingMinutes: 30 },
    { conversationId: "c2", contactName: "Luz", storeId: null, assignedUserId: "a", assignedUserName: "Ana", waitingMinutes: 25 },
  ],
  members: [seller("a", "Ana", 9), seller("b", "Beto", 1)],
  reviews: [],
} as TeamBoard;

beforeEach(() => {
  jest.clearAllMocks();
  access = { isSupervisor: true };
});

describe("Reasignar a quien tenga menos carga", () => {
  it("si el servidor falla, avisa y no deja un error suelto", async () => {
    const unhandled = jest.fn();
    process.on("unhandledRejection", unhandled);
    team.reassignConversation.mockResolvedValueOnce({} as never).mockRejectedValueOnce(new Error("503"));
    const onDone = jest.fn();
    render(<BoardWaiting board={board} onDone={onDone} />, { wrapper: wrap() });
    fireEvent.click(screen.getByRole("button", { name: /Reasignar a quien tenga menos carga/ }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(toast.error).toHaveBeenCalledWith("Se reasignaron 1 de 2 chats. Los demás siguen en espera.");
    await new Promise((r) => setTimeout(r, 0));
    process.off("unhandledRejection", unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });

  it("si falla el primero, dice que siguen en espera", async () => {
    team.reassignConversation.mockRejectedValue(new Error("503"));
    const onDone = jest.fn();
    render(<BoardWaiting board={board} onDone={onDone} />, { wrapper: wrap() });
    fireEvent.click(screen.getByRole("button", { name: /Reasignar a quien tenga menos carga/ }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(team.reassignConversation).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith("No se pudo reasignar. Los chats siguen en espera.");
  });
});

describe("useTeamMembers", () => {
  it("a la Asesora no le pide GET /crm/team/members", async () => {
    access = { isSupervisor: false };
    const { result } = renderHook(() => useTeamMembers(), { wrapper: wrap() });
    await new Promise((r) => setTimeout(r, 10));
    expect(team.listTeamMembers).not.toHaveBeenCalled();
    expect(result.current.data).toBeUndefined();
  });

  it("a la supervisora sí le trae el equipo", async () => {
    team.listTeamMembers.mockResolvedValue([{ userId: "b", userName: "Beto" }] as never);
    const { result } = renderHook(() => useTeamMembers(), { wrapper: wrap() });
    await waitFor(() => expect(result.current.data).toEqual([{ userId: "b", userName: "Beto" }]));
  });
});
