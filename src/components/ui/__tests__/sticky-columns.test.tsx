import { syncStickyColumns } from "../sticky-columns";

/** Tabla con anchos de encabezado dados; `s` = columna sticky. */
function buildTable(cols: Array<{ w: number; s?: boolean }>, rows = 2) {
  const table = document.createElement("table");
  const thead = table.createTHead();
  const head = thead.insertRow();
  cols.forEach(({ w, s }) => {
    const th = document.createElement("th");
    if (s) th.style.position = "sticky";
    th.getBoundingClientRect = () => ({ width: w }) as DOMRect;
    head.appendChild(th);
  });
  const tbody = table.createTBody();
  for (let r = 0; r < rows; r++) {
    const tr = tbody.insertRow();
    cols.forEach(({ s }) => {
      const td = tr.insertCell();
      if (s) td.style.position = "sticky";
    });
  }
  // Fila de "cargando" con colSpan: no se toca.
  const loading = tbody.insertRow().insertCell();
  loading.colSpan = cols.length;
  document.body.appendChild(table);
  return table;
}

describe("syncStickyColumns", () => {
  it("suma el ancho real de las columnas fijas, solapando 1px, a la izquierda y a la derecha", () => {
    const table = buildTable([
      { w: 130, s: true },
      { w: 96, s: true },
      { w: 200 },
      { w: 300 },
      { w: 140, s: true },
      { w: 150, s: true },
    ]);
    syncStickyColumns(table);
    for (const row of Array.from(table.rows).slice(0, 3)) {
      const c = row.cells;
      expect(c[0].style.left).toBe("0px");
      expect(c[1].style.left).toBe("129px");
      expect(c[2].style.left).toBe("");
      expect(c[4].style.right).toBe("149px");
      expect(c[5].style.right).toBe("0px");
    }
    const loading = table.rows[table.rows.length - 1].cells[0];
    expect(loading.style.left).toBe("");
  });

  it("una columna que deja de ser sticky (variante responsiva) no suma y pierde su offset", () => {
    const table = buildTable([{ w: 130, s: true }, { w: 96, s: true }, { w: 200 }]);
    syncStickyColumns(table);
    expect(table.rows[1].cells[1].style.left).toBe("129px");

    table.rows[0].cells[0].style.position = "";
    table.rows[1].cells[0].style.position = "";
    syncStickyColumns(table);
    expect(table.rows[1].cells[0].style.left).toBe("");
    // La columna normal (p. ej. una casilla) se va con el scroll: la fija siguiente pega al borde.
    expect(table.rows[1].cells[1].style.left).toBe("0px");
  });
});
