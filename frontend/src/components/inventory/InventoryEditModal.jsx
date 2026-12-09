
import React, { useEffect, useState } from "react";
import { X, Save, Package } from "lucide-react";
import { supabase } from "../../supabase";
import "./InventoryEditModal.css";

export default function InventoryEditModal({
  variant,
  onClose,
  onSaved,
}) {
  const product = variant?.products || {};

  const [form, setForm] = useState({
    size: "",
    color: "",
    stock: "0",
  });

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (variant) {
      setForm({
        size: variant.size || "Única",
        color: variant.color || "Único",
        stock: String(variant.stock ?? 0),
      });
    }
  }, [variant]);

  if (!variant) return null;

  function normalizeSku(value) {
    return value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toUpperCase()
      .trim()
      .replace(/[^A-Z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  }

  async function handleSubmit(e) {
    e.preventDefault();

    const size = form.size.trim();
    const color = form.color.trim();
    const stock = Number(form.stock);

    if (!size || !color) {
      setError("Debes ingresar una talla y un color.");
      return;
    }

    if (!Number.isInteger(stock) || stock < 0) {
      setError("La existencia debe ser un número entero igual o mayor a cero.");
      return;
    }

    setSaving(true);
    setError("");

    try {
      const code = product.code || "PRODUCTO";

      const newSku = [
        code,
        normalizeSku(size),
        normalizeSku(color),
      ].join("-");

      // Actualizar talla, color y SKU.
      const { error: updateError } = await supabase
        .from("product_variants")
        .update({
          size,
          color,
          sku: newSku,
        })
        .eq("id", variant.id)
        .eq("product_id", variant.product_id);

      if (updateError) throw updateError;

      // Registrar el stock final real y conservar el historial.
      if (stock !== Number(variant.stock)) {
        const { error: movementError } = await supabase.rpc(
          "register_inventory_movement",
          {
            p_variant_id: variant.id,
            p_movement_type: "ajuste",
            p_quantity: stock,
            p_reason: "Corrección de inventario",
            p_notes: "Actualización desde el formulario de inventario",
          },
        );

        if (movementError) throw movementError;
      }

      await onSaved?.();
      onClose();
    } catch (err) {
      setError(err.message || "No se pudo actualizar el inventario.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="inventoryEditOverlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <form
        className="inventoryEditModal"
        onSubmit={handleSubmit}
      >
        <div className="inventoryEditHeader">
          <div>
            <span className="inventoryEditEyebrow">
              DIVINAS IMPORT / ADMINISTRACIÓN
            </span>
            <h2>Editar inventario</h2>
            <p>Actualiza las características y existencias del producto.</p>
          </div>

          <button
            type="button"
            className="inventoryEditClose"
            onClick={onClose}
            disabled={saving}
            aria-label="Cerrar"
          >
            <X size={20} />
          </button>
        </div>

        <div className="inventoryEditProduct">
          {product.image_url ? (
            <img
              src={product.image_url}
              alt={product.name || "Producto"}
              className="inventoryEditImage"
            />
          ) : (
            <div className="inventoryEditImagePlaceholder">
              <Package size={32} />
            </div>
          )}

          <div className="inventoryEditProductInfo">
            <h3>{product.name || "Producto sin nombre"}</h3>
            <span>
              Código: <strong>{product.code || "Sin código"}</strong>
            </span>
            <span>
              SKU actual: {variant.sku || "Sin SKU"}
            </span>
            <span>
              Existencia actual: <strong>{variant.stock ?? 0}</strong>
            </span>
          </div>
        </div>

        <div className="inventoryEditFields">
          <label>
            Talla
            <input
              type="text"
              value={form.size}
              onChange={(e) =>
                setForm({ ...form, size: e.target.value })
              }
              placeholder="Ej. Única, S, M, L..."
              required
            />
          </label>

          <label>
            Color
            <input
              type="text"
              value={form.color}
              onChange={(e) =>
                setForm({ ...form, color: e.target.value })
              }
              placeholder="Ej. Negro, Blanco..."
              required
            />
          </label>

          <label className="inventoryEditStockField">
            Existencia disponible
            <input
              type="number"
              min="0"
              step="1"
              value={form.stock}
              onChange={(e) =>
                setForm({ ...form, stock: e.target.value })
              }
              required
            />
            <small>
              Ingresa la cantidad física real que tienes disponible.
            </small>
          </label>
        </div>

        {error && (
          <div className="inventoryEditError">
            {error}
          </div>
        )}

        <div className="inventoryEditActions">
          <button
            type="button"
            className="inventoryEditCancel"
            onClick={onClose}
            disabled={saving}
          >
            Cancelar
          </button>

          <button
            type="submit"
            className="inventoryEditSave"
            disabled={saving}
          >
            <Save size={17} />
            {saving ? "Guardando..." : "Guardar cambios"}
          </button>
        </div>
      </form>
    </div>
  );
}
