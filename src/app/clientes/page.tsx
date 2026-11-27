"use client";

import { useEffect, useState } from "react";
import { toWhatsAppDigits } from "@/lib/phone";
import { useQuery } from "@tanstack/react-query";
import { HeaderConfig } from "@/components/header/HeaderConfig";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import {
  Plus,
  Search,
  Edit,
  Trash2,
  Download,
  Filter,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { WhatsAppIcon } from "@/components/shared/WhatsAppIcon";
import ClienteModal from "@/components/modals/ClienteModal";
import { Client } from "@/interfaces/ICliente";
import { clientPurchaseAmounts } from "@/utils/clientPurchaseAmounts";
import { toast } from "sonner";
import { findByCompany, toggleClienteActivo } from "@/api/clientes/route";
import { getBrands, getCategories } from "@/api/Productos";
import { Skeleton } from "@/components/ui/skeleton";
import { Pagination } from "@/components/ui/pagination";
import { useRouter } from "next/navigation";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const ITEMS_PER_PAGE = 10;

export default function ClientesPage() {
  const [searchQuery, setSearchQuery] = useState("");
  const [openModal, setOpenModal] = useState(false);
  const [selectedCliente, setSelectedCliente] = useState<Client | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedBrand, setSelectedBrand] = useState<string>("all");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const { auth } = useAuth();

  const companyId = auth?.company?.id;
  const canFetch = !!auth?.accessToken && !!companyId;
  const clientsQuery = useQuery({
    queryKey: ["company-clients", companyId, auth?.user?.id, selectedBrand, selectedCategory],
    enabled: canFetch,
    queryFn: async ({ signal }) => {
      const response = await findByCompany(companyId!, {
        brandId: selectedBrand !== "all" ? selectedBrand : undefined,
        categoryId: selectedCategory !== "all" ? selectedCategory : undefined,
      }, signal);
      if (!Array.isArray(response.data)) throw new Error("Respuesta de clientes inválida");
      return response.data;
    },
    retry: false,
  });
  const filtersQuery = useQuery({
    queryKey: ["company-client-filters", companyId, auth?.user?.id],
    enabled: canFetch,
    queryFn: async () => {
      const [brands, categories] = await Promise.all([getBrands(), getCategories()]);
      return { brands, categories };
    },
    retry: false,
  });
  const clients = clientsQuery.data ?? [];
  const loading = clientsQuery.isLoading;
  const brands = filtersQuery.data?.brands ?? [];
  const categories = filtersQuery.data?.categories ?? [];
  const fetchClients = clientsQuery.refetch;

  const filtered = clients.filter((c) => {
    const q = searchQuery.toLowerCase();

    return (
      c.fullName.toLowerCase().includes(q) ||
      (c.phoneNumber?.toLowerCase() ?? "").includes(q) ||
      c.clientType.toLowerCase().includes(q) ||
      c.id?.toLowerCase().includes(q)
    );
  });

  // Pagination
  const totalPages = Math.ceil(filtered.length / ITEMS_PER_PAGE);
  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const endIndex = startIndex + ITEMS_PER_PAGE;
  const paginatedClients = filtered.slice(startIndex, endIndex);

  // Reset to page 1 when search changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, selectedBrand, selectedCategory, companyId]);

  if (!auth) return null;
  if (clientsQuery.isError) return <main className="p-6 space-y-4"><HeaderConfig title="Clientes" description="Gestión de clientes y contactos" /><div role="alert">No se pudieron cargar los clientes del negocio.</div><Button onClick={() => void fetchClients()} disabled={clientsQuery.isFetching}>Reintentar</Button></main>;

  const handleClienteSaved = async () => {
    setOpenModal(false);
    setSelectedCliente(null);
    await fetchClients();
  };

  const handleToggleActivo = async (cliente: Client) => {
    if (!cliente.id) return;
    try {
      const res = await toggleClienteActivo(cliente.id);

      toast.success("Cliente actualizado correctamente");
      fetchClients();
    } catch (error) {
      toast.error("Error al actualizar cliente");
      console.error(error);
    }
  };

  const handleWhatsApp = (phoneNumber: string, clientName?: string) => {
    const cleanPhone = toWhatsAppDigits(phoneNumber);

    const message = `Hola${clientName ? ` ${clientName}` : ""}! Te contactamos de Powip.`;

    window.open(
      `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`,
      "_blank",
    );
  };

  const getClientTypeBadge = (type: string) => {
    const typeUpper = type.toUpperCase();
    switch (typeUpper) {
      case "VIP":
        return (
          <Badge className="bg-primary/10 text-primary hover:bg-primary/10">
            VIP
          </Badge>
        );
      case "PREMIUM":
        return (
          <Badge className="bg-blue-100 text-blue-700 hover:bg-blue-100">
            PREMIUM
          </Badge>
        );
      default:
        return (
          <Badge variant="outline" className="text-muted-foreground">
            TRADICIONAL
          </Badge>
        );
    }
  };

  const handleExportExcel = () => {
    // Preparar datos para exportar
    const exportData = filtered.map((c, index) => ({
      "N°": index + 1,
      Nombre: c.fullName,
      Teléfono: c.phoneNumber || "-",
      Ciudad: c.city || "-",
      Distrito: c.district || "-",
      Provincia: c.province || "-",
      "Total Compras": c.totalPurchases || 0,
      "Montos por moneda": clientPurchaseAmounts(c),
      "Última Compra": c.lastPurchaseDate
        ? new Date(c.lastPurchaseDate).toLocaleDateString("es-PE")
        : "-",
      Tipo: c.clientType,
      Estado: c.isActive ? "Activo" : "Inactivo",
    }));

    // Crear CSV
    const headers = Object.keys(exportData[0] || {}).join(",");
    const rows = exportData.map((row) =>
      Object.values(row)
        .map((val) => `"${val}"`)
        .join(","),
    );
    const csv = [headers, ...rows].join("\n");

    // Descargar
    const blob = new Blob(["\ufeff" + csv], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute(
      "download",
      `clientes_${new Date().toISOString().split("T")[0]}.csv`,
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    toast.success(`${exportData.length} clientes exportados a Excel`);
  };

  return (
    <div className="flex h-screen  w-full overflow-hidden">
      <main className="flex-1 p-4 md:p-6 flex flex-col overflow-hidden">
        {filtersQuery.isError && <div role="alert" className="mb-4 space-y-2"><p>No se pudieron cargar los filtros de clientes.</p><Button onClick={() => void filtersQuery.refetch()}>Reintentar filtros</Button></div>}
        {/* Header with centered title and button on right */}
        <div className="relative mb-4">
          <div className="text-center">
            <HeaderConfig
              title="Clientes"
              description="Gestión de clientes y contactos"
            />
          </div>
          <Button
            size="sm"
            className="mt-3 w-full bg-teal-600 hover:bg-teal-700 md:absolute md:right-0 md:top-1/2 md:mt-0 md:w-auto md:-translate-y-1/2"
            onClick={() => {
              setSelectedCliente(null);
              setOpenModal(true);
            }}
          >
            <Plus className="mr-2 h-4 w-4" />
            Agregar cliente
          </Button>
        </div>

        <Card className="flex-1 overflow-hidden">
          <CardContent className="p-4 flex flex-col h-full">
            {/* Search and Export */}
            <div className="mb-4 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
              <div className="flex flex-col md:flex-row gap-2 w-full md:w-auto">
                <div className="relative w-full md:w-64">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Buscar por nombre o teléfono..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-9"
                  />
                </div>

                <Select value={selectedBrand} onValueChange={setSelectedBrand}>
                  <SelectTrigger className="w-full md:w-48 bg-white">
                    <SelectValue placeholder="Filtrar por Marca" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todas las marcas</SelectItem>
                    {brands.map((brand) => (
                      <SelectItem key={brand.id} value={brand.id}>
                        {brand.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select
                  value={selectedCategory}
                  onValueChange={setSelectedCategory}
                >
                  <SelectTrigger className="w-full md:w-48 bg-white">
                    <SelectValue placeholder="Filtrar por Categoría" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todas las categorías</SelectItem>
                    {categories.map((cat) => (
                      <SelectItem key={cat.id} value={cat.id}>
                        {cat.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {auth?.user?.role === "ADMIN" && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleExportExcel}
                  disabled={filtered.length === 0}
                  className="w-full md:w-auto"
                >
                  <Download className="h-4 w-4 mr-2" />
                  Exportar Excel
                </Button>
              )}
            </div>

            {/* Table - auto height based on content */}
            <div className="rounded-md border overflow-y-auto max-h-[calc(100vh-350px)]">
              <Table className="w-full">
                <TableHeader className="sticky top-0 bg-background z-10">
                  <TableRow>
                    <TableHead className="border-r w-12">N°</TableHead>
                    <TableHead className="border-r">Nombre</TableHead>
                    <TableHead className="border-r">Teléfono</TableHead>
                    <TableHead className="border-r">Ciudad</TableHead>
                    <TableHead className="border-r text-center w-20">
                      Nro Compras
                    </TableHead>
                    <TableHead className="border-r text-right w-24">
                      Montos por moneda
                    </TableHead>
                    <TableHead className="border-r w-28">
                      Última Compra
                    </TableHead>
                    <TableHead className="border-r">Tipo</TableHead>
                    <TableHead className="border-r w-20">Estado</TableHead>
                    <TableHead className="text-center w-24">Acciones</TableHead>
                  </TableRow>
                </TableHeader>

                <TableBody>
                  {loading ? (
                    // Skeleton rows
                    [...Array(8)].map((_, i) => (
                      <TableRow key={i}>
                        <TableCell className="border-r">
                          <Skeleton className="h-4 w-8" />
                        </TableCell>
                        <TableCell className="border-r">
                          <Skeleton className="h-4 w-32" />
                        </TableCell>
                        <TableCell className="border-r">
                          <Skeleton className="h-4 w-24" />
                        </TableCell>
                        <TableCell className="border-r">
                          <Skeleton className="h-4 w-20" />
                        </TableCell>
                        <TableCell className="border-r">
                          <Skeleton className="h-4 w-10" />
                        </TableCell>
                        <TableCell className="border-r">
                          <Skeleton className="h-4 w-16" />
                        </TableCell>
                        <TableCell className="border-r">
                          <Skeleton className="h-4 w-20" />
                        </TableCell>
                        <TableCell className="border-r">
                          <Skeleton className="h-5 w-20" />
                        </TableCell>
                        <TableCell className="border-r">
                          <Skeleton className="h-5 w-16" />
                        </TableCell>
                        <TableCell>
                          <Skeleton className="h-8 w-16 mx-auto" />
                        </TableCell>
                      </TableRow>
                    ))
                  ) : paginatedClients.length > 0 ? (
                    paginatedClients.map((c, index) => (
                      <TableRow key={c.id} className="hover:bg-muted/50">
                        <TableCell className="border-r font-medium text-center">
                          {startIndex + index + 1}
                        </TableCell>
                        <TableCell className="border-r">{c.fullName}</TableCell>
                        <TableCell className="border-r">
                          {c.phoneNumber || "-"}
                        </TableCell>
                        <TableCell className="border-r">
                          {c.city || "-"}
                        </TableCell>
                        <TableCell className="border-r text-center">
                          {c.totalPurchases ?? 0}
                        </TableCell>
                        <TableCell className="border-r text-right font-medium">
                          {clientPurchaseAmounts(c)}
                        </TableCell>
                        <TableCell className="border-r text-sm">
                          {c.lastPurchaseDate
                            ? new Date(c.lastPurchaseDate).toLocaleDateString(
                                "es-PE",
                              )
                            : "-"}
                        </TableCell>
                        <TableCell className="border-r">
                          {getClientTypeBadge(c.clientType)}
                        </TableCell>

                        <TableCell className="border-r">
                          <Badge
                            className={
                              c.isActive
                                ? "bg-green-100 text-green-700 hover:bg-green-100"
                                : "bg-gray-100 text-gray-600 hover:bg-gray-100"
                            }
                          >
                            {c.isActive ? "Activo" : "Inactivo"}
                          </Badge>
                        </TableCell>

                        <TableCell>
                          <div className="flex justify-center gap-1">
                            <Button
                              size="icon"
                              variant="outline"
                              className="h-8 w-8 bg-green-500 hover:bg-green-600 text-white border-green-600"
                              onClick={() => {
                                if (c.phoneNumber) {
                                  handleWhatsApp(c.phoneNumber, c.fullName);
                                } else {
                                  toast.error(
                                    "El cliente no tiene un teléfono registrado",
                                  );
                                }
                              }}
                              title="WhatsApp"
                            >
                              <WhatsAppIcon className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              onClick={() => {
                                setSelectedCliente(c);
                                setOpenModal(true);
                              }}
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              onClick={() => {
                                handleToggleActivo(c);
                              }}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell
                        colSpan={10}
                        className="text-center py-6 text-muted-foreground"
                      >
                        No se encontraron clientes.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>

          {/* Pagination - fixed at bottom */}
          {!loading && (
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              totalItems={filtered.length}
              itemsPerPage={ITEMS_PER_PAGE}
              onPageChange={setCurrentPage}
              itemName="clientes"
            />
          )}
        </Card>
      </main>

      <ClienteModal
        open={openModal}
        onClose={() => {
          setOpenModal(false);
        }}
        cliente={selectedCliente}
        onClienteSaved={handleClienteSaved}
      />
    </div>
  );
}
