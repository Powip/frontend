/**
 * Tests: useTemaEnBody — la paleta del mockup vive en `body` (no en un div) para que los portales de Radix
 * (diálogos, cajones, tooltips, menús) también la hereden, y se va al salir del superadmin.
 */
import { renderHook } from "@testing-library/react";
import { useTemaEnBody } from "../_components/armazon/useTemaEnBody";

afterEach(() => {
  document.body.className = "";
});

it("pone sa-tema y la fuente en body y las saca al desmontar", () => {
  const { unmount } = renderHook(() => useTemaEnBody("fuente-x"));

  expect(document.body).toHaveClass("sa-tema", "fuente-x");

  unmount();

  expect(document.body).not.toHaveClass("sa-tema");
  expect(document.body).not.toHaveClass("fuente-x");
});

it("no toca las clases que ya tenía body", () => {
  document.body.classList.add("ya-estaba");
  const { unmount } = renderHook(() => useTemaEnBody("fuente-x"));

  expect(document.body).toHaveClass("ya-estaba", "sa-tema", "fuente-x");

  unmount();

  expect(document.body).toHaveClass("ya-estaba");
});
