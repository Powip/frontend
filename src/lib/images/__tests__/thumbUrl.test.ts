import { thumbUrl } from "../thumbUrl";

describe("thumbUrl", () => {
  it("pide a Shopify la foto al doble del tamaño en pantalla y conserva su versión", () => {
    expect(thumbUrl("https://cdn.shopify.com/s/files/1/polo.jpg?v=123", 40)).toBe("https://cdn.shopify.com/s/files/1/polo.jpg?v=123&width=80");
  });
  it("redondea hacia arriba y reemplaza un ancho previo", () => {
    expect(thumbUrl("https://cdn.shopify.com/polo.jpg?width=2048", 36.5)).toBe("https://cdn.shopify.com/polo.jpg?width=73");
  });
  it.each([
    "https://res.cloudinary.com/powip/image/upload/polo.jpg",
    "https://cdn.shopify.com.evil.test/polo.jpg",
    "/img/local.png",
    "data:image/png;base64,AAAA",
    "blob:http://localhost/1",
    "no es una url",
  ])("deja igual lo que no es del CDN de Shopify: %s", (src) => {
    expect(thumbUrl(src, 40)).toBe(src);
  });
});
