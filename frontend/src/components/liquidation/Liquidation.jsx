import { useEffect, useMemo, useState } from "react";
import {
  Search,
  RefreshCw,
  Tag,
  Percent,
  CheckSquare,
  Square,
  XCircle,
  Pencil,
  ImageOff,
} from "lucide-react";
import { supabase } from "../../supabase";
import "./liquidation.css";

const money = (value) =>
  `$${Number(value || 0).toLocaleString("es-EC", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

// Redondea al múltiplo de $0,50 más cercano.
export const getLiquidationPrice = (price, discount) => {
  const original = Number(price || 0);
  const percent = Number(discount || 0);
  return Math.round(original * (1 - percent / 100) * 2) / 2;
};

const getCategoryName = (product, categories) => {
  const relation = Array.isArray(product.categories)
    ? product.categories[0]
    : product.categories;

  return (
    relation?.name ||
    categories.find((category) => category.id === product.category_id)?.name ||
    "Sin categoría"
  );
};

function ProductImage({ product }) {
  const [failed, setFailed] = useState(false);

  if (!product.image_url || failed) {
    return (
      <div className="liquidation-product-image liquidation-product-image-empty">
        <ImageOff size={21} />
        <span>Sin foto</span>
      </div>
    );
  }

  return (
    <img
      className="liquidation-product-image"
      src={product.image_url}
      alt={product.name || "Producto"}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}

export default function Liquidation({ onProductsChange }) {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [selected, setSelected] = useState([]);
  const [bulkDiscount, setBulkDiscount] = useState("20");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = async () => {
    if (!supabase) {
      setError("No se encontró la conexión con Supabase.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const [productsResult, categoriesResult] = await Promise.all([
        supabase
          .from("products")
          .select(
            "id,name,code,price,image_url,is_active,is_on_sale,sale_discount_percent,category_id,categories(name)",
          )
          .order("name", { ascending: true }),
        supabase.from("categories").select("id,name").order("name"),
      ]);

      if (productsResult.error) throw productsResult.error;
      if (categoriesResult.error) throw categoriesResult.error;

      setProducts(productsResult.data || []);
      setCategories(categoriesResult.data || []);
    } catch (err) {
      console.error("Error cargando productos de liquidación:", err);
      setError(err.message || "No se pudieron cargar los productos.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("es");

    return products.filter((product) => {
      const searchable =
        `${product.name || ""} ${product.code || ""} ${getCategoryName(product, categories)}`.toLocaleLowerCase(
          "es",
        );
      const matchesText = !term || searchable.includes(term);
      const matchesFilter =
        filter === "ALL" ||
        (filter === "SALE" && product.is_on_sale) ||
        (filter === "NORMAL" && !product.is_on_sale);
      const matchesCategory =
        categoryFilter === "ALL" ||
        String(product.category_id || "") === categoryFilter;

      return matchesText && matchesFilter && matchesCategory;
    });
  }, [products, categories, search, filter, categoryFilter]);

  const selectedCount = selected.length;
  const saleCount = products.filter((product) => product.is_on_sale).length;
  const allVisibleSelected =
    filtered.length > 0 &&
    filtered.every((product) => selected.includes(product.id));

  const toggleSelected = (id) => {
    setSelected((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
    );
  };

  const selectVisible = () => {
    const visibleIds = filtered.map((product) => product.id);

    setSelected((current) =>
      allVisibleSelected
        ? current.filter((id) => !visibleIds.includes(id))
        : [...new Set([...current, ...visibleIds])],
    );
  };

  const applyBulkDiscount = async () => {
    const discount = Number(bulkDiscount);

    if (!selected.length) {
      setError("Selecciona al menos un producto.");
      setNotice("");
      return;
    }

    if (!Number.isFinite(discount) || discount <= 0 || discount > 100) {
      setError("El descuento debe ser mayor que 0 y máximo 100%.");
      setNotice("");
      return;
    }

    setSaving(true);
    setError("");
    setNotice("");

    try {
      const { error: updateError } = await supabase
        .from("products")
        .update({
          is_on_sale: true,
          sale_discount_percent: discount,
          updated_at: new Date().toISOString(),
        })
        .in("id", selected);

      if (updateError) throw updateError;

      const count = selected.length;
      setSelected([]);
      setNotice(`Liquidación aplicada a ${count} producto(s).`);
      await load();
      onProductsChange?.();
    } catch (err) {
      console.error("Error aplicando liquidación:", err);
      setError(err.message || "No se pudo aplicar el descuento.");
    } finally {
      setSaving(false);
    }
  };

  const updateOne = async (product, discount) => {
    const value = Number(discount);

    if (!Number.isFinite(value) || value <= 0 || value > 100) {
      setError("El descuento debe ser mayor que 0 y máximo 100%.");
      setNotice("");
      return;
    }

    setSaving(true);
    setError("");
    setNotice("");

    try {
      const { error: updateError } = await supabase
        .from("products")
        .update({
          is_on_sale: true,
          sale_discount_percent: value,
          updated_at: new Date().toISOString(),
        })
        .eq("id", product.id);

      if (updateError) throw updateError;

      setNotice(`Descuento actualizado para ${product.name}.`);
      await load();
      onProductsChange?.();
    } catch (err) {
      console.error("Error actualizando descuento:", err);
      setError(err.message || "No se pudo actualizar el descuento.");
    } finally {
      setSaving(false);
    }
  };

  const editOne = async (product) => {
    if (typeof window.promptAction !== "function") {
      window.notify?.("No está disponible el cuadro de edición personalizado.", "error");
      return;
    }

    const next = await window.promptAction(
      `Nuevo porcentaje de descuento para ${product.name}`,
      String(product.sale_discount_percent || 20),
      {
        title: "Editar descuento",
        confirmText: "Guardar descuento",
        cancelText: "Cancelar",
        type: "info",
        inputLabel: "Porcentaje de descuento",
        inputType: "number",
      },
    );

    if (next !== null) await updateOne(product, next);
  };

  const removeOne = async (product) => {
    const confirmed = await window.confirmAction(
      `¿Deseas retirar ${product.name} de liquidación? El producto conservará su precio original y seguirá en su categoría.`,
      {
        title: "Retirar de liquidación",
        confirmText: "Sí, retirar",
        cancelText: "Cancelar",
        type: "warning",
      },
    );

    if (!confirmed) return;

    setSaving(true);
    setError("");
    setNotice("");

    try {
      const { error: updateError } = await supabase
        .from("products")
        .update({
          is_on_sale: false,
          sale_discount_percent: null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", product.id);

      if (updateError) throw updateError;

      setSelected((current) => current.filter((id) => id !== product.id));

      window.notify?.(
        `${product.name} fue retirado de liquidación correctamente.`,
        "success",
      );

      await load();
      onProductsChange?.();
    } catch (err) {
      console.error("Error retirando producto de liquidación:", err);

      window.notify?.(
        err.message || "No se pudo retirar el producto.",
        "error",
      );
    } finally {
      setSaving(false);
    }
  };

  const renderProductActions = (product) =>
    product.is_on_sale ? (
      <div className="liquidation-actions">
        <span className="liquidation-active">En liquidación</span>
        <button
          type="button"
          onClick={() => editOne(product)}
          disabled={saving}
        >
          <Pencil size={14} /> Editar
        </button>
        <button
          type="button"
          className="liquidation-remove"
          onClick={() => removeOne(product)}
          disabled={saving}
        >
          <XCircle size={14} /> Retirar
        </button>
      </div>
    ) : (
      <span className="liquidation-inactive">Sin liquidación</span>
    );

  return (
    <section className="liquidation-page">
      <header className="liquidation-heading">
        <div className="liquidation-heading-copy">
          <span className="liquidation-eyebrow">GESTIÓN DE PROMOCIONES</span>
          <h2>
            <Tag size={23} /> Liquidación
          </h2>
          <p>
            Selecciona productos y configura descuentos sin cambiar su categoría
            ni su precio original.
          </p>
        </div>

        <button
          type="button"
          className="liquidation-refresh"
          onClick={load}
          disabled={loading || saving}
        >
          <RefreshCw size={16} /> Actualizar
        </button>
      </header>

      <div className="liquidation-stats">
        <div className="liquidation-stat-card">
          <span>Productos registrados</span>
          <strong>{products.length}</strong>
        </div>
        <div className="liquidation-stat-card">
          <span>En liquidación</span>
          <strong>{saleCount}</strong>
        </div>
        <div className="liquidation-stat-card">
          <span>Seleccionados</span>
          <strong>{selectedCount}</strong>
        </div>
      </div>

      <div className="liquidation-panel">
        <div className="liquidation-toolbar">
          <label className="liquidation-search">
            <Search size={17} />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por producto o código..."
              aria-label="Buscar productos"
            />
          </label>

          <select
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            aria-label="Filtrar productos"
          >
            <option value="ALL">Todos los productos</option>
            <option value="SALE">En liquidación</option>
            <option value="NORMAL">Sin liquidación</option>
          </select>
          <select
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value)}
            aria-label="Filtrar por categoría"
          >
            <option value="ALL">Todas las categorías</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </div>

        <div className="liquidation-bulk">
          <button
            type="button"
            className="liquidation-select"
            onClick={selectVisible}
            disabled={loading || !filtered.length}
          >
            {allVisibleSelected ? (
              <CheckSquare size={17} />
            ) : (
              <Square size={17} />
            )}
            {allVisibleSelected ? "Quitar selección" : "Seleccionar visibles"}
          </button>

          <label className="liquidation-discount-label">
            Descuento para seleccionados
            <span className="liquidation-percent-input">
              <input
                type="number"
                min="1"
                max="100"
                step="1"
                value={bulkDiscount}
                onChange={(event) => setBulkDiscount(event.target.value)}
                aria-label="Porcentaje de descuento"
              />
              <Percent size={15} />
            </span>
          </label>

          <button
            type="button"
            className="liquidation-apply"
            onClick={applyBulkDiscount}
            disabled={saving || loading || !selected.length}
          >
            {saving ? "Guardando..." : "Aplicar descuento"}
          </button>
        </div>

        {error && <div className="liquidation-alert error">{error}</div>}
        {notice && <div className="liquidation-alert success">{notice}</div>}

        {loading ? (
          <p className="liquidation-empty">Cargando productos...</p>
        ) : (
          <>
            {/* Tabla para pantallas medianas y grandes */}
            <div className="liquidation-table-wrap">
              <table className="liquidation-table">
                <thead>
                  <tr>
                    <th className="liquidation-check-column"></th>
                    <th>PRODUCTO</th>
                    <th>CATEGORÍA</th>
                    <th>PRECIO ORIGINAL</th>
                    <th>DESCUENTO</th>
                    <th>PRECIO LIQUIDACIÓN</th>
                    <th>ESTADO / ACCIÓN</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((product) => {
                    const discount = Number(product.sale_discount_percent || 0);
                    const salePrice = getLiquidationPrice(
                      product.price,
                      discount,
                    );

                    return (
                      <tr key={product.id}>
                        <td>
                          <input
                            type="checkbox"
                            checked={selected.includes(product.id)}
                            onChange={() => toggleSelected(product.id)}
                            aria-label={`Seleccionar ${product.name}`}
                          />
                        </td>
                        <td>
                          <div className="liquidation-product-info">
                            <ProductImage product={product} />
                            <div className="liquidation-product-details">
                              <strong>{product.name}</strong>
                              <small>{product.code}</small>
                            </div>
                          </div>
                        </td>
                        <td>{getCategoryName(product, categories)}</td>
                        <td>{money(product.price)}</td>
                        <td>
                          {product.is_on_sale ? (
                            <strong className="liquidation-red">
                              {discount}%
                            </strong>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td>
                          {product.is_on_sale ? (
                            <>
                              <strong className="liquidation-price">
                                {money(salePrice)}
                              </strong>
                              <small className="liquidation-original">
                                Antes {money(product.price)}
                              </small>
                            </>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td>{renderProductActions(product)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Tarjetas para teléfonos */}
            <div className="liquidation-mobile-list">
              {filtered.map((product) => {
                const discount = Number(product.sale_discount_percent || 0);
                const salePrice = getLiquidationPrice(product.price, discount);

                return (
                  <article className="liquidation-mobile-card" key={product.id}>
                    <div className="liquidation-mobile-card-top">
                      <label className="liquidation-mobile-check">
                        <input
                          type="checkbox"
                          checked={selected.includes(product.id)}
                          onChange={() => toggleSelected(product.id)}
                          aria-label={`Seleccionar ${product.name}`}
                        />
                        <span>Seleccionar producto</span>
                      </label>
                      {product.is_on_sale && (
                        <span className="liquidation-mobile-badge">
                          -{discount}%
                        </span>
                      )}
                    </div>

                    <div className="liquidation-mobile-product">
                      <ProductImage product={product} />
                      <div className="liquidation-mobile-product-copy">
                        <strong>{product.name}</strong>
                        <small>Código: {product.code}</small>
                        <small>{getCategoryName(product, categories)}</small>
                      </div>
                    </div>

                    <div className="liquidation-mobile-prices">
                      <div>
                        <span>Precio original</span>
                        <strong
                          className={
                            product.is_on_sale
                              ? "liquidation-mobile-old-price"
                              : ""
                          }
                        >
                          {money(product.price)}
                        </strong>
                      </div>
                      <div>
                        <span>Precio liquidación</span>
                        <strong className="liquidation-mobile-sale-price">
                          {product.is_on_sale ? money(salePrice) : "—"}
                        </strong>
                      </div>
                    </div>

                    <div className="liquidation-mobile-actions">
                      {renderProductActions(product)}
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}

        {!loading && !filtered.length && (
          <p className="liquidation-empty">No se encontraron productos.</p>
        )}

        <p className="liquidation-footnote">
          El precio mostrado se redondea al múltiplo de $0,50 más cercano. Esta
          pantalla administra la liquidación; la conexión del precio al catálogo
          y a las proformas debe implementarse también en el backend.
        </p>
      </div>
    </section>
  );
}
