import React, { useEffect, useMemo, useRef, useState } from "react";

import { supabase } from "./supabase";
import Layaways from "./components/layaways/Layaways";
import Proformas from "./components/proformas/Proformas";

import Categories from "./components/categories/Categories";

import Customers from "./components/customers/Customers";

import Sales from "./components/sales/Sales";

import Inventory from "./components/inventory/Inventory";
import Liquidation from "./components/liquidation/Liquidation";

import Userss from "./components/users/Users";

import {
  Search,
  ShoppingBag,
  Menu,
  Plus,
  Minus,
  Trash2,
  Package,
  Users,
  Tags,
  ClipboardList,
  Store,
  LogOut,
  ImagePlus,
  CheckCircle,
  Filter,
  ArrowLeft,
  Percent,
  Boxes,
  Receipt,
  Flame,
} from "lucide-react";

const money = (n) =>
  "$" +
  Number(n || 0)
    .toFixed(2)

    .replace(/\.00$/, "")
    .replace(/(\.\d)0$/, "$1");

const round50 = (n) => Math.round(n * 2) / 2;

function promoPrice(price, pct) {
  return round50(Number(price) * (1 - Number(pct || 0) / 100));
}

// Supabase suele devolver un máximo de filas por consulta.
// Esta función pagina los resultados para no dejar productos o variantes fuera.
async function fetchAllRows(queryFactory, pageSize = 1000) {
  const rows = [];
  let from = 0;

  while (true) {
    const { data, error } = await queryFactory().range(
      from,
      from + pageSize - 1,
    );
    if (error) throw error;

    const page = data || [];
    rows.push(...page);

    if (page.length < pageSize) break;
    from += pageSize;
  }

  return rows;
}

const STORE_CACHE_TTL = 60 * 1000;

function readStoreCache(key) {
  try {
    const raw = sessionStorage.getItem(`divinas-store-v2:${key}`);
    if (!raw) return null;
    const cached = JSON.parse(raw);
    if (!cached || Date.now() - cached.savedAt > STORE_CACHE_TTL) {
      sessionStorage.removeItem(`divinas-store-v2:${key}`);
      return null;
    }
    return cached.value;
  } catch {
    return null;
  }
}

function writeStoreCache(key, value) {
  try {
    sessionStorage.setItem(
      `divinas-store-v2:${key}`,
      JSON.stringify({ savedAt: Date.now(), value }),
    );
  } catch {
    // La tienda sigue funcionando aunque el navegador no permita almacenar caché.
  }
}

function clearStoreCache() {
  try {
    Object.keys(sessionStorage)
      .filter((key) => key.startsWith("divinas-store-v2:"))
      .forEach((key) => sessionStorage.removeItem(key));
  } catch {
    // No bloquear operaciones administrativas por un fallo de caché.
  }
}

function App() {
  const [products, setProducts] = useState([]),
    [categories, setCategories] = useState([]),
    [discounts, setDiscounts] = useState([]),
    [variants, setVariants] = useState([]);

  const [loading, setLoading] = useState(true),
    [categoryLoading, setCategoryLoading] = useState(false),
    [config, setConfig] = useState(!!supabase),
    [query, setQuery] = useState(""),
    [cat, setCat] = useState(""),
    [showLiquidation, setShowLiquidation] = useState(false),
    [cart, setCart] = useState([]),
    [page, setPage] = useState("store"),
    [admin, setAdmin] = useState(false),
    [sidebarOpen, setSidebarOpen] = useState(false),
    [user, setUser] = useState(null),
    [modal, setModal] = useState(false),
    [optionProduct, setOptionProduct] = useState(null),
    [selectedVariantId, setSelectedVariantId] = useState(""),
    [selectedQty, setSelectedQty] = useState(1),
    [imageViewer, setImageViewer] = useState(null),
    [edit, setEdit] = useState(null),
    [message, setMessage] = useState(""),
    [loginEmail, setLoginEmail] = useState(""),
    [loginPassword, setLoginPassword] = useState(""),
    [loginError, setLoginError] = useState("");

  const [form, setForm] = useState({
    name: "",
    code: "",
    description: "",
    category: "Ropa damas",
    price: "",
    image_url: "",
    is_new_collection: false,
    sizes: "S,M,L",
    colors: "Negro,Blanco",
    stock: "0",
  });

  const [customer, setCustomer] = useState({
    full_name: "",

    phone: "",

    city: "",

    address: "",

    delivery_type: "ENVIO",
  });

  const [payment, setPayment] = useState("PENDIENTE"),
    [saleItems, setSaleItems] = useState([]),
    [discountForm, setDiscountForm] = useState({
      name: "Black Weekend",

      category_id: "",

      percentage: 10,

      start_at: "",

      end_at: "",
    });

  const [editingDiscountId, setEditingDiscountId] = useState(null);
  const [recoveryDraft, setRecoveryDraft] = useState(null);
  const [variantStockEdits, setVariantStockEdits] = useState({});
  const [adminProductSearch, setAdminProductSearch] = useState("");
  const [adminProductCategory, setAdminProductCategory] = useState("");

  // Carga completa reservada para el administrador. La tienda pública nunca
  // descarga todos los productos ni todas las variantes al entrar.
  async function load() {
    if (!supabase) {
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const [productRows, categoryRows, discountRows, variantRows] =
        await Promise.all([
          fetchAllRows(() =>
            supabase
              .from("products")
              .select("*,categories(name)")
              .eq("is_active", true)
              .order("created_at", { ascending: false })
              .order("id"),
          ),
          fetchAllRows(() =>
            supabase
              .from("categories")
              .select("*")
              .eq("is_active", true)
              .order("name")
              .order("id"),
          ),
          fetchAllRows(() =>
            supabase
              .from("category_discounts")
              .select("*")
              .order("created_at", { ascending: false })
              .order("id"),
          ),
          fetchAllRows(() =>
            supabase
              .from("product_variants")
              .select("id,product_id,size,color,stock,sku")
              .order("id"),
          ),
        ]);

      setProducts(productRows);
      setCategories(categoryRows);
      setDiscounts(discountRows);
      setVariants(variantRows);
    } catch (error) {
      console.error("Error cargando datos administrativos:", error);
      setMessage(
        "No se pudo actualizar la información. Revisa la conexión e inténtalo nuevamente.",
      );
    } finally {
      setLoading(false);
    }
  }

  // Carga inicial ligera: categorías, descuentos y únicamente Nueva colección.
  async function loadStoreInitial(force = false) {
    if (!supabase) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const cachedCategories = !force && readStoreCache("categories");
    const cachedDiscounts = !force && readStoreCache("discounts");
    const cachedCollection = !force && readStoreCache("new-collection");

    // Cada bloque se resuelve de forma independiente: un error en descuentos
    // no debe impedir que aparezcan categorías o productos.
    const [categoryResult, discountResult, collectionResult] =
      await Promise.allSettled([
        cachedCategories
          ? Promise.resolve(cachedCategories)
          : fetchAllRows(() =>
              supabase.from("categories").select("*").order("name").order("id"),
            ),
        cachedDiscounts
          ? Promise.resolve(cachedDiscounts)
          : fetchAllRows(() =>
              supabase
                .from("category_discounts")
                .select("*")
                .order("created_at", { ascending: false })
                .order("id"),
            ),
        cachedCollection
          ? Promise.resolve(cachedCollection)
          : (async () => {
              const featured = await fetchAllRows(() =>
                supabase
                  .from("products")
                  .select("*,categories(name)")
                  .eq("is_active", true)
                  .eq("is_new_collection", true)
                  .order("created_at", { ascending: false })
                  .order("id"),
              );
              const ids = featured.map((product) => product.id);
              const featuredVariants = ids.length
                ? await fetchAllRows(() =>
                    supabase
                      .from("product_variants")
                      .select("id,product_id,size,color,stock,sku")
                      .in("product_id", ids)
                      .order("id"),
                  )
                : [];
              return { products: featured, variants: featuredVariants };
            })(),
      ]);

    if (categoryResult.status === "fulfilled") {
      const rows = categoryResult.value || [];
      setCategories(rows);
      if (!cachedCategories) writeStoreCache("categories", rows);
    } else {
      console.error("Error cargando categorías:", categoryResult.reason);
    }

    if (discountResult.status === "fulfilled") {
      const rows = discountResult.value || [];
      setDiscounts(rows);
      if (!cachedDiscounts) writeStoreCache("discounts", rows);
    } else {
      console.error("Error cargando descuentos:", discountResult.reason);
      setDiscounts([]);
    }

    if (collectionResult.status === "fulfilled") {
      const data = collectionResult.value || { products: [], variants: [] };
      setProducts(data.products || []);
      setVariants(data.variants || []);
      if (!cachedCollection) writeStoreCache("new-collection", data);
    } else {
      console.error("Error cargando Nueva colección:", collectionResult.reason);
      setProducts([]);
      setVariants([]);
      setMessage(
        "No se pudo cargar Nueva colección. Revisa la consola para ver el error de Supabase.",
      );
    }

    setLoading(false);
  }

  // Carga de categoría basada en la lógica comprobada en producción.
  // Solo incorpora productos que tengan al menos una variante con stock.
  async function loadCategory(category) {
    if (!category || !supabase) return;

    setShowLiquidation(false);
    setCat(category.name);
    setQuery("");
    setCategoryLoading(true);

    const cacheKey = `category:${category.id}`;

    try {
      let result = readStoreCache(cacheKey);

      if (!result) {
        const rows = await fetchAllRows(() =>
          supabase
            .from("products")
            .select("*,categories(name)")
            .eq("is_active", true)
            .eq("category_id", category.id)
            .order("created_at", { ascending: false })
            .order("id"),
        );

        const ids = rows.map((product) => product.id);
        const variantRows = ids.length
          ? await fetchAllRows(() =>
              supabase
                .from("product_variants")
                .select("id,product_id,size,color,stock,sku")
                .in("product_id", ids)
                .order("id"),
            )
          : [];

        result = {
          products: rows,
          variants: variantRows,
          queriedProductIds: ids.map(String),
        };

        writeStoreCache(cacheKey, result);
      }

      const resultProducts = result.products || [];
      const resultVariants = result.variants || [];
      const queriedIds = new Set(
        (result.queriedProductIds || result.products.map((p) => p.id)).map(
          String,
        ),
      );

      // Conserva Nueva colección y productos de otras categorías.
      setProducts((current) => {
        const keep = current.filter(
          (product) =>
            product.is_new_collection === true ||
            String(product.category_id) !== String(category.id),
        );

        const merged = new Map(
          keep.map((product) => [String(product.id), product]),
        );

        resultProducts.forEach((product) =>
          merged.set(String(product.id), product),
        );

        return [...merged.values()];
      });

      setVariants((current) => {
        const keep = current.filter(
          (variant) => !queriedIds.has(String(variant.product_id)),
        );

        const merged = new Map(
          keep.map((variant) => [String(variant.id), variant]),
        );

        resultVariants.forEach((variant) =>
          merged.set(String(variant.id), variant),
        );

        return [...merged.values()];
      });
    } catch (error) {
      console.error(`Error cargando categoría ${category.name}:`, error);
      setMessage(`No se pudieron cargar los productos de ${category.name}.`);
    } finally {
      setCategoryLoading(false);

      // Regresa al inicio del catálogo al seleccionar una categoría.
      requestAnimationFrame(() => {
        document.getElementById("catalogo")?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });
    }
  }

  // Carga bajo demanda de los productos que están en liquidación.
  async function loadLiquidation() {
    if (!supabase) return;

    setShowLiquidation(true);
    setCat("Liquidación");
    setQuery("");
    setCategoryLoading(true);

    try {
      const cacheKey = "liquidation";
      let result = readStoreCache(cacheKey);

      if (!result) {
        const rows = await fetchAllRows(() =>
          supabase
            .from("products")
            .select("*,categories(name)")
            .eq("is_active", true)
            .eq("is_on_sale", true)
            .order("updated_at", { ascending: false })
            .order("id"),
        );

        const ids = rows.map((product) => product.id);
        const variantRows = ids.length
          ? await fetchAllRows(() =>
              supabase
                .from("product_variants")
                .select("id,product_id,size,color,stock,sku")
                .in("product_id", ids)
                .order("id"),
            )
          : [];

        result = { products: rows, variants: variantRows };
        writeStoreCache(cacheKey, result);
      }

      const resultProducts = result.products || [];
      const resultVariants = result.variants || [];
      const ids = new Set(resultProducts.map((product) => String(product.id)));

      setProducts((current) => {
        const keep = current.filter((product) => !ids.has(String(product.id)));
        const merged = new Map(
          keep.map((product) => [String(product.id), product]),
        );
        resultProducts.forEach((product) =>
          merged.set(String(product.id), product),
        );
        return [...merged.values()];
      });

      setVariants((current) => {
        const keep = current.filter(
          (variant) => !ids.has(String(variant.product_id)),
        );
        const merged = new Map(
          keep.map((variant) => [String(variant.id), variant]),
        );
        resultVariants.forEach((variant) =>
          merged.set(String(variant.id), variant),
        );
        return [...merged.values()];
      });
    } catch (error) {
      console.error("Error cargando productos en liquidación:", error);
      setMessage("No se pudieron cargar los productos en liquidación.");
    } finally {
      setCategoryLoading(false);
      requestAnimationFrame(() => {
        document.getElementById("catalogo")?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });
    }
  }

  useEffect(() => {
    loadStoreInitial();

    if (supabase)
      supabase.auth.getSession().then(async ({ data }) => {
        const current = data.session?.user || null;

        setUser(current);

        if (
          window.location.pathname.replace(/\/$/, "") === "/admin" &&
          current
        ) {
          const { data: profile } = await supabase

            .from("profiles")

            .select("role,is_active")

            .eq("id", current.id)

            .single();

          if (
            profile?.is_active &&
            ["ADMIN", "VENDEDORA"].includes(profile.role)
          ) {
            setAdmin(true);

            setPage("dashboard");
            await load();
          } else {
            await supabase.auth.signOut();

            setUser(null);

            setLoginError(
              "Tu usuario no tiene permisos para ingresar al administrador.",
            );
          }
        }
      });
  }, []);

  const activeDiscount = (product) => {
    // La liquidación individual del producto tiene prioridad sobre descuentos de categoría.
    if (product.is_on_sale && Number(product.sale_discount_percent) > 0) {
      return Number(product.sale_discount_percent);
    }

    const d = discounts.find(
      (x) =>
        String(x.category_id) === String(product.category_id) && x.is_active,
    );

    return d ? Number(d.percentage) : 0;
  };

  // Índice rápido de productos con al menos una variante disponible.
  const stockProductIds = useMemo(
    () =>
      new Set(
        variants
          .filter((v) => Number(v.stock) > 0)
          .map((v) => String(v.product_id)),
      ),
    [variants],
  );

  // Nueva colección: todos los productos marcados que tengan stock.
  const newCollectionProducts = useMemo(
    () =>
      products.filter(
        (product) =>
          product.is_new_collection === true &&
          stockProductIds.has(String(product.id)),
      ),
    [products, stockProductIds],
  );

  // El catálogo filtra por el ID real de la categoría, igual que producción.
  // No depende de la relación categories(name), que puede venir nula en Supabase.
  const selectedCategory =
    categories.find(
      (category) => category.is_active === true && category.name === cat,
    ) || null;

  const filtered = useMemo(() => {
    if (!selectedCategory && !showLiquidation) return [];

    const search = query.toLocaleLowerCase("es").trim();

    return products.filter((product) => {
      const text =
        `${product.name || ""} ${product.code || ""} ${product.description || ""}`
          .toLocaleLowerCase("es")
          .trim();

      const matchesSection = showLiquidation
        ? product.is_on_sale === true
        : String(product.category_id) === String(selectedCategory?.id);

      return (
        matchesSection &&
        stockProductIds.has(String(product.id)) &&
        text.includes(search)
      );
    });
  }, [products, selectedCategory, showLiquidation, query, stockProductIds]);

  // Las categorías vienen directamente de la tabla categories.
  const availableCategories = useMemo(
    () =>
      categories
        .filter((category) => category.is_active === true)
        .slice()
        .sort((a, b) => (a.name || "").localeCompare(b.name || "", "es")),
    [categories],
  );

  // Búsqueda y categoría se combinan en memoria: no generan consultas nuevas.
  const adminFilteredProducts = useMemo(() => {
    const term = adminProductSearch.toLocaleLowerCase("es").trim();
    return products.filter((product) => {
      const matchesCategory =
        !adminProductCategory ||
        String(product.category_id) === String(adminProductCategory);
      const searchable =
        `${product.name || ""} ${product.code || ""}`.toLocaleLowerCase("es");
      return matchesCategory && searchable.includes(term);
    });
  }, [products, adminProductSearch, adminProductCategory]);

  const openProductOptions = (product) => {
    const productVariants = variants.filter(
      (v) => String(v.product_id) === String(product.id) && Number(v.stock) > 0,
    );
    setOptionProduct(product);
    setSelectedVariantId(productVariants[0]?.id || "");
    setSelectedQty(1);
  };

  const selectedVariant = optionProduct
    ? variants.find(
        (v) =>
          String(v.id) === String(selectedVariantId) &&
          String(v.product_id) === String(optionProduct.id),
      ) || null
    : null;

  const selectedStock = Math.max(0, Number(selectedVariant?.stock || 0));
  const selectedCartQty = selectedVariant
    ? cart.find((item) => item.variant?.id === selectedVariant.id)?.qty || 0
    : 0;
  const remainingSelectedStock = Math.max(0, selectedStock - selectedCartQty);

  const addSelectedToCart = () => {
    if (!optionProduct || !selectedVariant) {
      alert("Este producto no tiene combinaciones disponibles.");
      return;
    }
    if (selectedStock < 1) {
      alert("Esta combinación está agotada.");
      return;
    }

    const key = `${optionProduct.id}-${selectedVariant.id}`;
    const currentQty = cart.find((item) => item.key === key)?.qty || 0;
    if (currentQty + selectedQty > selectedStock) {
      alert(
        `Solo puedes agregar ${Math.max(0, selectedStock - currentQty)} unidades más de esta combinación.`,
      );
      return;
    }

    setCart((old) => {
      const found = old.find((item) => item.key === key);
      return found
        ? old.map((item) =>
            item.key === key ? { ...item, qty: item.qty + selectedQty } : item,
          )
        : [
            ...old,
            {
              key,
              product: optionProduct,
              variant: selectedVariant,
              qty: selectedQty,
            },
          ];
    });
    setOptionProduct(null);
    setPage("store");
  };

  const subtotal = cart.reduce(
    (s, x) =>
      s + promoPrice(x.product.price, activeDiscount(x.product)) * x.qty,

    0,
  );

  async function signIn(e) {
    e.preventDefault();

    setLoginError("");

    if (!supabase) {
      setLoginError("Falta configurar Supabase en el frontend.");

      return;
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: loginEmail,

      password: loginPassword,
    });

    if (error) {
      setLoginError("Correo o contraseña incorrectos.");

      return;
    }

    const { data: profile, error: profileError } = await supabase

      .from("profiles")

      .select("role,is_active")

      .eq("id", data.user.id)

      .single();

    if (
      profileError ||
      !profile?.is_active ||
      !["ADMIN", "VENDEDORA"].includes(profile.role)
    ) {
      await supabase.auth.signOut();

      setLoginError(
        "Este usuario no tiene permisos para acceder al administrador.",
      );

      return;
    }

    setUser(data.user);

    setAdmin(true);

    setPage("dashboard");
    await load();

    window.history.replaceState({}, "", "/admin");
  }

  async function saveProduct(e) {
    e.preventDefault();

    if (!supabase) {
      alert("No hay conexión con la base de datos.");
      return;
    }

    const category = categories.find((c) => c.name === form.category);
    if (!category) {
      alert("Selecciona una categoría válida.");
      return;
    }
    if (
      !form.name.trim() ||
      !form.code.trim() ||
      !Number.isFinite(Number(form.price))
    ) {
      alert("Completa el nombre, código y precio del producto.");
      return;
    }

    const payload = {
      name: form.name.trim(),
      code: form.code.trim(),
      description: form.description,
      category_id: category.id,
      price: Number(form.price),
      image_url: form.image_url,
      is_new_collection: !!form.is_new_collection,
      is_active: true,
    };

    // Guardar primero la ficha general del producto.
    const res = edit
      ? await supabase
          .from("products")
          .update(payload)
          .eq("id", edit.id)
          .select()
          .single()
      : await supabase.from("products").insert(payload).select().single();

    if (res.error) {
      alert(`Error al guardar el producto: ${res.error.message}`);
      return;
    }

    const product = res.data;
    const unique = (value, fallback) => [
      ...new Set(
        (value || fallback)
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean),
      ),
    ];
    const sizes = unique(form.sizes, "Única");
    const colors = unique(form.colors, "Único");
    if (!sizes.length || !colors.length) {
      alert("Debes ingresar al menos una talla y un color.");
      return;
    }

    // product_variants es la fuente oficial del inventario.
    const { data: existingVariants, error: fetchError } = await supabase
      .from("product_variants")
      .select("id,product_id,size,color,sku,stock")
      .eq("product_id", product.id);

    if (fetchError) {
      alert(`Error consultando el inventario: ${fetchError.message}`);
      return;
    }

    const normalize = (value) =>
      String(value || "")
        .trim()
        .toLocaleLowerCase("es");
    const existing = existingVariants || [];
    const byCombination = new Map();
    existing.forEach((variant) => {
      const key = `${normalize(variant.size)}::${normalize(variant.color)}`;
      if (!byCombination.has(key)) byCombination.set(key, variant);
    });

    const initialStock = Math.max(0, Math.floor(Number(form.stock) || 0));
    const updates = [];
    const inserts = [];

    for (const size of sizes) {
      for (const color of colors) {
        const key = `${normalize(size)}::${normalize(color)}`;
        const current = byCombination.get(key);
        if (current) {
          // Mantener ID/SKU existentes y actualizar solo el stock editado.
          const stockValue =
            variantStockEdits[String(current.id)] ?? current.stock ?? 0;
          const stock = Math.max(0, Math.floor(Number(stockValue) || 0));
          if (stock !== Number(current.stock || 0)) {
            updates.push(
              supabase
                .from("product_variants")
                .update({ stock })
                .eq("id", current.id)
                .eq("product_id", product.id),
            );
          }
        } else {
          // Una combinación nueva se crea con stock inicial (0 al editar, salvo que se indique).
          inserts.push({
            product_id: product.id,
            size,
            color,
            stock: edit ? 0 : initialStock,
            sku: `${payload.code}-${size}-${color}`.replace(/\s+/g, "-"),
          });
        }
      }
    }

    const updateResults = await Promise.all(updates);
    const failedUpdate = updateResults.find((result) => result.error);
    if (failedUpdate?.error) {
      alert(`Error al actualizar el inventario: ${failedUpdate.error.message}`);
      return;
    }

    if (inserts.length) {
      const { error: insertError } = await supabase
        .from("product_variants")
        .insert(inserts);
      if (insertError) {
        alert(
          `No se pudieron crear las nuevas variantes: ${insertError.message}`,
        );
        return;
      }
    }

    // No se eliminan variantes antiguas: se conserva su historial e identificación.
    setModal(false);
    setEdit(null);
    setVariantStockEdits({});
    clearStoreCache();
    await load();
    setMessage("Producto y variantes actualizados correctamente.");
  }

  async function uploadPhoto(file) {
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      alert("Selecciona un archivo de imagen válido.");
      return;
    }

    try {
      // Leer la fotografía original
      const imageUrl = URL.createObjectURL(file);

      const image = new Image();

      image.src = imageUrl;

      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = reject;
      });

      // Calcular dimensiones sin deformar la imagen
      const MAX_WIDTH = 1200;
      const MAX_HEIGHT = 1200;

      const ratio = Math.min(
        MAX_WIDTH / image.width,
        MAX_HEIGHT / image.height,
        1,
      );

      const width = Math.round(image.width * ratio);
      const height = Math.round(image.height * ratio);

      const canvas = document.createElement("canvas");

      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext("2d");

      ctx.drawImage(image, 0, 0, width, height);

      // Convertir a WebP
      const compressedBlob = await new Promise((resolve, reject) => {
        canvas.toBlob(
          (blob) => {
            if (blob) resolve(blob);
            else reject(new Error("No se pudo comprimir la fotografía."));
          },
          "image/webp",
          0.8,
        );
      });

      URL.revokeObjectURL(imageUrl);

      // Crear nombre único para la imagen
      const path = `${Date.now()}-${Math.random().toString(36).slice(2)}.webp`;

      // Subir imagen comprimida a Supabase
      const { error } = await supabase.storage
        .from("product-images")
        .upload(path, compressedBlob, {
          upsert: false,
          contentType: "image/webp",
          cacheControl: "31536000",
        });

      if (error) throw error;

      // Obtener URL pública
      const { data } = supabase.storage
        .from("product-images")
        .getPublicUrl(path);

      setForm((f) => ({
        ...f,
        image_url: data.publicUrl,
      }));

      const originalKB = (file.size / 1024).toFixed(0);
      const compressedKB = (compressedBlob.size / 1024).toFixed(0);

      alert(
        `Fotografía optimizada correctamente.\n\n` +
          `Original: ${originalKB} KB\n` +
          `Optimizada: ${compressedKB} KB`,
      );
    } catch (error) {
      console.error("Error al optimizar fotografía:", error);
      alert("No se pudo procesar la fotografía. Inténtalo nuevamente.");
    }
  }

  async function checkout() {
    let whatsappWindow = null;

    try {
      const fullName = customer.full_name.trim();

      const phone = customer.phone.trim();

      const city = customer.city.trim();

      if (!fullName || !phone || !city) {
        alert(
          "Ingresa tus nombres, número de teléfono y ciudad para continuar.",
        );

        return;
      }

      if (!cart.length) {
        alert("Tu carrito está vacío.");

        return;
      } // Abrimos la pestaña desde el clic del usuario para evitar que el navegador
      // bloquee WhatsApp después de esperar la respuesta del servidor.

      whatsappWindow = window.open("about:blank", "_blank");

      const payload = {
        customer: {
          full_name: fullName,

          phone,

          city,
        },

        items: cart.map((x) => ({
          product_id: x.product.id,

          variant_id: x.variant?.id || null,

          quantity: x.qty,
        })),
      };

      const apiUrl = import.meta.env.VITE_API_URL;

      if (!apiUrl) {
        throw new Error("Falta configurar VITE_API_URL en el frontend.");
      }

      const r = await fetch(`${apiUrl.replace(/\/$/, "")}/store/proformas`, {
        method: "POST",

        headers: { "Content-Type": "application/json" },

        body: JSON.stringify(payload),
      });

      const data = await r.json().catch(() => ({}));

      if (!r.ok) {
        if (whatsappWindow) whatsappWindow.close();

        alert(data.error || "No se pudo guardar la proforma.");

        return;
      }

      const lines = (data.items || [])
        .map((i, index) => {
          const selected = cart[index];
          const variantDetails = selected?.variant
            ? ` | Modelo: ${selected.variant.sku || selected.variant.id} | Color: ${selected.variant.color || "No especificado"} | Talla: ${selected.variant.size || "No especificada"}`
            : "";
          return `• ${i.name} (${i.code})${variantDetails} | ${i.quantity} x ${money(i.unit_price)} = ${money(i.line_total)}`;
        })
        .join("\n");

      const message = `Hola, deseo realizar este pedido en DIVINAS IMPORT.

Proforma: ${data.proforma_number}

Cliente: ${fullName}

Teléfono: ${phone}

Ciudad: ${city}



${lines}



Subtotal: ${money(data.subtotal)}

IVA (0%): ${money(0)}

TOTAL: ${money(data.total)}



Quedo pendiente de confirmar envío o entrega.`;

      const whatsappUrl = `https://wa.me/593986086415?text=${encodeURIComponent(message)}`;

      if (whatsappWindow) {
        whatsappWindow.location.href = whatsappUrl;
      } else {
        // Alternativa si el navegador bloqueó la nueva pestaña.

        window.location.href = whatsappUrl;
      }

      alert(
        "¡Proforma guardada correctamente! Se abrirá WhatsApp para compartir tu pedido.",
      );

      setCart([]);

      setCustomer({
        full_name: "",

        phone: "",

        city: "",

        address: "",

        delivery_type: "ENVIO",
      });

      setPage("store");
    } catch (error) {
      console.error("Error al generar la proforma:", error);

      if (whatsappWindow && !whatsappWindow.closed) whatsappWindow.close();

      alert(
        error.message ||
          "Ocurrió un error al generar tu proforma. Inténtalo nuevamente.",
      );
    }
  }

  async function createDiscount(e) {
    e.preventDefault();

    const wasEditing = Boolean(editingDiscountId);
    const payload = {
      name: discountForm.name.trim(),
      category_id: discountForm.category_id,
      percentage: Number(discountForm.percentage),
      start_at: discountForm.start_at || null,
      end_at: discountForm.end_at || null,
    };

    if (!payload.name || !payload.category_id) {
      alert("Ingresa el nombre y selecciona una categoría.");
      return;
    }

    const result = wasEditing
      ? await supabase
          .from("category_discounts")
          .update(payload)
          .eq("id", editingDiscountId)
      : await supabase
          .from("category_discounts")
          .insert({ ...payload, is_active: true });

    if (result.error) {
      alert(result.error.message);
      return;
    }

    setDiscountForm({
      name: "Black Weekend",
      category_id: "",
      percentage: 10,
      start_at: "",
      end_at: "",
    });
    setEditingDiscountId(null);

    clearStoreCache();
    await load();
    setMessage(
      wasEditing
        ? "Descuento actualizado correctamente"
        : "Descuento publicado en la tienda",
    );
  }

  async function toggleDiscount(discount) {
    const { error } = await supabase
      .from("category_discounts")
      .update({ is_active: !discount.is_active })
      .eq("id", discount.id);

    if (error) {
      alert(error.message);
      return;
    }

    clearStoreCache();
    await load();
    setMessage(
      discount.is_active ? "Descuento deshabilitado" : "Descuento habilitado",
    );
  }

  function editDiscount(discount) {
    setEditingDiscountId(discount.id);
    setDiscountForm({
      name: discount.name || "",
      category_id: discount.category_id || "",
      percentage: discount.percentage ?? 10,
      start_at: discount.start_at || "",
      end_at: discount.end_at || "",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function cancelDiscountEdit() {
    setEditingDiscountId(null);
    setDiscountForm({
      name: "Black Weekend",
      category_id: "",
      percentage: 10,
      start_at: "",
      end_at: "",
    });
  }

  async function saveProforma() {
    if (!customer.full_name || !saleItems.length) {
      alert("Ingresa cliente y productos");

      return;
    }

    const totalUnits = saleItems.reduce((n, x) => n + x.qty, 0);

    const payload = {
      customer,

      items: saleItems.map((x) => {
        const pct = activeDiscount(x.product);

        const finalPct = pct > 0 ? pct : totalUnits >= 4 ? 10 : 0;

        return {
          product_id: x.product.id,

          variant_id: x.variant?.id || null,

          quantity: x.qty,

          unit_price: round50(x.product.price * (1 - finalPct / 100)),

          discount_percent: finalPct,
        };
      }),

      delivery_type: customer.delivery_type,
    };

    const r = await fetch(`${import.meta.env.VITE_API_URL}/admin/proformas`, {
      method: "POST",

      headers: {
        "Content-Type": "application/json",

        Authorization: `Bearer ${(await supabase.auth.getSession()).data.session?.access_token || ""}`,
      },

      body: JSON.stringify(payload),
    });

    const data = await r.json();

    if (!r.ok) {
      alert(data.error || "Error al crear proforma");

      return;
    }

    alert(`Proforma ${data.proforma_number} creada`);

    setSaleItems([]);
  }

  async function confirmSale(proformaId) {
    try {
      const apiUrl = import.meta.env.VITE_API_URL;

      if (!apiUrl) {
        throw new Error("Falta configurar VITE_API_URL.");
      }

      const { data } = await supabase.auth.getSession();

      const baseUrl = apiUrl.endsWith("/") ? apiUrl.slice(0, -1) : apiUrl;

      const r = await fetch(
        `${baseUrl}/admin/proformas/${proformaId}/confirm`,

        {
          method: "POST",

          headers: {
            Authorization: `Bearer ${data.session?.access_token || ""}`,
          },
        },
      );

      const result = await r.json();

      if (!r.ok) {
        throw new Error(result.message || "No se pudo confirmar la proforma.");
      }

      alert("Proforma confirmada como venta correctamente.");

      return true;
    } catch (error) {
      console.error("Error al confirmar venta:", error);

      alert(error.message || "Error al confirmar la venta.");

      return false;
    }
  }

  const adminNav = [
    ["dashboard", "Resumen", Store],

    ["products", "Productos", Package],

    ["customers", "Clientes", Users],

    ["categories", "Categorías", Tags],

    ["discounts", "Descuentos", Percent],

    ["proformas", "Proformas", ClipboardList],
    ["layaways", "Apartados", ClipboardList],

    ["liquidation", "Liquidación", Flame],

    ["sales", "Ventas", Receipt],

    ["inventory", "Inventario", Boxes],

    ["users", "Usuarios", Users],
  ];

  const isAdminUrl = window.location.pathname.replace(/\/$/, "") === "/admin";

  if (isAdminUrl && !user)
    return (
      <div className="loginpage">
               {" "}
        <form className="loginbox" onSubmit={signIn}>
                    <img src="/divinas-logo.png" />         {" "}
          <span>ÁREA ADMINISTRATIVA</span>          <h1>Iniciar sesión</h1>     
              <p>Ingresa con tu cuenta autorizada de DIVINAS IMPORT.</p>       
           {" "}
          <label>
                        Correo electrónico            {" "}
            <input
              type="email"
              required
              autoComplete="username"
              value={loginEmail}
              onChange={(e) => setLoginEmail(e.target.value)}
            />
                     {" "}
          </label>
                   {" "}
          <label>
                        Contraseña            {" "}
            <input
              type="password"
              required
              autoComplete="current-password"
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
            />
                     {" "}
          </label>
                   {" "}
          {loginError && <div className="loginerror">{loginError}</div>}       
           {" "}
          <button className="primary" type="submit">
                        Ingresar          {" "}
          </button>
                    <a href="/">Volver a la tienda</a>       {" "}
        </form>
             {" "}
      </div>
    );

  return (
    <div className="app">
      <style>{`
        .discountFormActions{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
        .discountCancel,.discountActions button{border:0;border-radius:8px;padding:10px 14px;font-weight:700;cursor:pointer}
        .discountCancel{background:#f1edf2;color:#5f5263}
        .discountList{display:grid;gap:12px;margin-top:18px}
        .discountItem{display:flex;justify-content:space-between;align-items:center;gap:15px;padding:16px;background:#fff;border:1px solid #eadced;border-radius:12px}
        .discountInfo strong{color:#884798;font-size:15px}
        .discountInfo p{margin:5px 0;color:#76647b;font-size:13px}
        .discountStatus{font-size:11px;font-weight:800}
        .discountActive{color:#16834a}
        .discountInactive{color:#999}
        .discountActions{display:flex;flex-wrap:wrap;gap:8px}
        .discountEdit{background:#f3eaf5;color:#884798}
        .discountDisable{background:#fff0e6;color:#c66a16}
        .discountEnable{background:#e8f7ed;color:#16834a}
        @media(max-width:600px){.discountItem{align-items:flex-start;flex-direction:column}.discountActions{width:100%}}
        .storeImageOverlay,.storeOptionsOverlay{position:fixed;inset:0;z-index:3000;background:rgba(20,15,22,.82);display:flex;align-items:center;justify-content:center;padding:18px}
        .storeImageOverlay{flex-direction:column;gap:12px}
        .storeImageOverlay img{max-width:min(92vw,900px);max-height:82vh;object-fit:contain;border-radius:12px;background:#fff}
        .storeImageOverlay span{color:#fff;font-weight:600}
        .storeImageClose,.storeOptionsClose{position:absolute;top:14px;right:18px;border:0;border-radius:50%;width:42px;height:42px;font-size:30px;line-height:1;background:#fff;color:#241b28;cursor:pointer}
        .storeOptionsOverlay{background:rgba(20,15,22,.62);overflow-y:auto}
        .storeOptionsModal{position:relative;background:#fff;color:#241b28;width:min(100%,520px);max-height:92vh;overflow-y:auto;border-radius:18px;padding:26px;box-shadow:0 18px 60px rgba(0,0,0,.25)}
        .storeOptionsProduct{display:flex;align-items:center;gap:16px;padding-right:34px;margin-bottom:22px}
        .storeOptionsProduct img{width:112px;height:132px;object-fit:cover;border-radius:12px}
        .storeOptionsProduct small{color:#884798}.storeOptionsProduct h2{font-size:20px;margin:6px 0}
        .storeOptionsProduct strong{color:#884798;font-size:20px}
        .storeOptionField{display:flex;flex-direction:column;gap:8px;font-weight:600;margin:16px 0}
        .storeOptionField select,.storeQtySelector input{width:100%;padding:11px;border:1px solid #d8cbdc;border-radius:9px;background:#fff;color:#241b28}
        .storeVariantInfo{display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:14px;background:#faf7fb;border-radius:10px;font-size:13px}
        .storeQtySelector{display:flex;align-items:center;gap:12px}
        .storeQtySelector button{width:40px;height:40px;border:1px solid #884798;border-radius:8px;background:#fff;color:#884798;display:grid;place-items:center}
        .storeQtySelector button:disabled,.storeOptionsAdd:disabled{opacity:.4;cursor:not-allowed}
        .storeQtySelector input{max-width:90px;text-align:center}
        .storeOptionsAdd{width:100%;border:0;border-radius:10px;padding:14px;background:#884798;color:#fff;font-weight:700;cursor:pointer;margin-top:12px}
        .storeOutOfStock{color:#b42318;font-weight:600}.storeStockNote{display:block;color:#756b78;font-size:12px;line-height:1.45;margin-top:12px}
        .qty button:disabled{opacity:.35;cursor:not-allowed}
        @media(max-width:560px){.storeOptionsModal{padding:22px 16px;border-radius:16px}.storeOptionsProduct img{width:88px;height:110px}.storeOptionsProduct h2{font-size:17px}.storeImageOverlay img{max-width:96vw;max-height:78vh}}

        .product-skeleton{min-width:0;overflow:hidden}
        .skeleton-image,.skeleton-line{background:linear-gradient(90deg,#f0eaf2 25%,#faf6fb 50%,#f0eaf2 75%);background-size:200% 100%;animation:divinasSkeleton 1.3s infinite;border-radius:10px}
        .skeleton-image{width:100%;aspect-ratio:4/5}
        .skeleton-line{height:12px;margin-top:12px;width:82%}
        .skeleton-line.short{width:48%;margin-top:8px}
        @keyframes divinasSkeleton{to{background-position:-200% 0}}
        @media(prefers-reduced-motion:reduce){.skeleton-image,.skeleton-line{animation:none}}


        .category-chips{position:sticky;top:64px;z-index:30;display:flex;align-items:center;gap:10px;width:100%;max-width:100%;overflow-x:auto;overflow-y:hidden;padding:10px 8px 14px;margin:0 0 22px;background:rgba(255,255,255,.97);backdrop-filter:blur(10px);scrollbar-width:thin;scroll-snap-type:x proximity;-webkit-overflow-scrolling:touch;box-sizing:border-box}
        .category-chips::-webkit-scrollbar{height:4px}.category-chips::-webkit-scrollbar-thumb{background:#d8c3df;border-radius:99px}
        .category-chip{flex:0 0 auto;min-height:44px;padding:11px 18px;border:1px solid transparent;border-radius:13px;color:#fff;font-size:14px;font-weight:700;letter-spacing:.1px;cursor:pointer;white-space:nowrap;box-shadow:0 3px 10px rgba(73,37,82,.10);transition:transform .18s ease,box-shadow .18s ease;scroll-snap-align:start;max-width: min(72vw, 220px);overflow:hidden;text-overflow:ellipsis}
        .category-chip:hover{transform:translateY(-2px);box-shadow:0 6px 15px rgba(73,37,82,.16)}.category-chip.active{outline:3px solid rgba(136,71,152,.22);outline-offset:2px;filter:saturate(1.12)}
        .category-chip-liquidation{background:linear-gradient(135deg,#f07819,#e33b45);box-shadow:0 3px 12px rgba(227,59,69,.2)}\n        .category-chip-0{background:#884798}.category-chip-1{background:#e58a28}.category-chip-2{background:#3976a8}.category-chip-3{background:#c65b88}.category-chip-4{background:#398b78}.category-chip-5{background:#6653a6}
        .catalog{width:100%;min-width:0;margin:0 0 30px}.catalog .search{margin-bottom:18px}
        @media(max-width:600px){.category-chips{gap:8px;margin-bottom:16px;padding-top:8px}.category-chip{min-height:40px;padding:10px 14px;font-size:13px;border-radius:11px}.catalog .sectionhead{gap:8px}}

        /* Nueva colección independiente y responsive */
        .featured-collection{grid-column:1/-1;width:100%;min-width:0;margin:0 0 30px}
        .featured-heading{display:flex;flex-direction:column;align-items:flex-start;gap:4px;margin:0 0 18px}
        .featured-heading span{color:#ff920d;font-size:10px;font-weight:800;letter-spacing:2.5px}
        .featured-heading h2{margin:0;color:#884798;font-family:Georgia,serif;font-size:clamp(23px,3vw,32px);line-height:1.15}
        .featured-heading>small{color:#88778d;white-space:nowrap}
        .featured-collection .grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:18px}
        .featured-collection .product,.catalog .product{min-width:0}
        .featured-collection .photo img,.catalog .photo img{display:block;width:100%;height:auto;aspect-ratio:4/5;object-fit:cover}
        @media(max-width:768px){.featured-collection .grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.featured-heading h2{font-size:25px}}
        @media(max-width:600px){.category-chips{top:56px;gap:8px;margin-bottom:14px;padding:8px 6px 12px}.category-chip{min-height:40px;padding:9px 13px;font-size:12px;border-radius:10px;max-width:68vw}.featured-heading h2{font-size:clamp(22px,7vw,27px)}.featured-heading span{font-size:9px;letter-spacing:2px}}
        @media(max-width:360px){.category-chips{gap:6px}.category-chip{padding:8px 11px;font-size:11px}}
      `}</style>
           {" "}
      <header className="top">
               {" "}
        <button
          className="iconbtn"
          onClick={() => {
            if (admin) {
              setSidebarOpen(!sidebarOpen);
            } else {
              setCat("");
              setShowLiquidation(false);
              setQuery("");
              setPage("store");
            }
          }}
        >
                  <Menu />       {" "}
        </button>
                <img src="/divinas-logo.png" />       {" "}
        <nav>
                   {" "}
          <button
            onClick={() => {
              setAdmin(false);
              setCat("");
              setShowLiquidation(false);
              setQuery("");
              setPage("store");
            }}
          >
                        Tienda          {" "}
          </button>
                   {" "}
          <button
            onClick={() => {
              setAdmin(false);
              setCat("");
              setShowLiquidation(false);
              setPage("store");
              setQuery("");
              window.setTimeout(() => {
                document
                  .getElementById("nueva-coleccion")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" });
              }, 100);
            }}
          >
            Nueva colección
          </button>
                    <button onClick={() => setPage("store")}>Ofertas</button>   
             {" "}
        </nav>
               {" "}
        <div className="topright">
                   {" "}
          <button
            className="iconbtn"
            onClick={() => {
              setPage("cart");

              setAdmin(false);
            }}
          >
                        <ShoppingBag />           {" "}
            <b>{cart.reduce((s, x) => s + x.qty, 0)}</b>         {" "}
          </button>
                 {" "}
        </div>
             {" "}
      </header>
           {" "}
      {!admin && page !== "cart" && (
        <>
                   {" "}
          <section className="hero hero-image-banner">
            <img
              src="/banner-navidad.png"
              alt="Colección de Navidad - Divinas Import"
              className="hero-banner-image"
            />

            <button
              className="hero-banner-button"
              onClick={() =>
                document
                  .getElementById("catalogo")
                  ?.scrollIntoView({ behavior: "smooth" })
              }
            >
              Comprar ahora
            </button>
          </section>
                           {" "}
        </>
      )}
           {" "}
      {!admin && page === "store" && (
        <main id="catalogo" className="store">
          <nav className="category-chips" aria-label="Categorías">
            <button
              type="button"
              className={`category-chip category-chip-liquidation ${showLiquidation ? "active" : ""}`}
              aria-pressed={showLiquidation}
              onClick={loadLiquidation}
            >
              🔥 Liquidación
            </button>
            {availableCategories.map((category, index) => (
              <button
                key={category.id}
                type="button"
                className={`category-chip category-chip-${index % 6} ${cat === category.name ? "active" : ""}`}
                aria-pressed={cat === category.name}
                onClick={() => loadCategory(category)}
              >
                {category.name}
              </button>
            ))}
          </nav>
          {cat && (
            <section className="catalog">
                         {" "}
              <div className="search">
                              <Search />             {" "}
                <input
                  placeholder="¿Qué estás buscando?"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                           {" "}
              </div>
                         {" "}
              <div className="sectionhead">
                             {" "}
                <div>
                                  <small>DIVINAS IMPORT</small>               {" "}
                  <h2>
                    {showLiquidation
                      ? "Liquidación"
                      : cat || "Explora nuestras categorías"}
                  </h2>
                               {" "}
                </div>
                              <span>{filtered.length} productos</span>         
                 {" "}
              </div>
                         {" "}
              {categoryLoading ? (
                <div className="grid">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div
                      className="product-skeleton"
                      key={`category-skeleton-${i}`}
                    >
                      <div className="skeleton-image" />
                      <div className="skeleton-line" />
                      <div className="skeleton-line short" />
                    </div>
                  ))}
                </div>
              ) : !cat ? (
                <p className="empty">
                  Selecciona una categoría para ver sus productos.
                </p>
              ) : !filtered.length ? (
                <p className="empty">
                  Pronto tendremos productos disponibles en esta categoría.
                </p>
              ) : (
                <div className="grid">
                                 {" "}
                  {filtered.map((p, index) => {
                    const pct = activeDiscount(p),
                      price = promoPrice(p.price, pct);

                    return (
                      <article className="product" key={p.id}>
                                             {" "}
                        <div className="photo">
                                                 {" "}
                          {pct > 0 && <label className="sale">-{pct}%</label>} 
                                               {" "}
                          {p.image_url ? (
                            <img
                              src={p.image_url}
                              alt={p.name}
                              loading={index < 4 ? "eager" : "lazy"}
                              decoding="async"
                              fetchPriority={index < 2 ? "high" : "auto"}
                              width="600"
                              height="700"
                              onClick={() => setImageViewer(p)}
                              style={{ cursor: "zoom-in" }}
                            />
                          ) : (
                            <div className="placeholder">DIVINAS</div>
                          )}
                                                 {" "}
                          <button
                            className="quick"
                            onClick={() => openProductOptions(p)}
                          >
                                                      Seleccionar opciones      
                                             {" "}
                          </button>
                                               {" "}
                        </div>
                                              <h3>{p.name}</h3>                 
                            <small>{p.code}</small>                     {" "}
                        <div className="prices">
                                                 {" "}
                          {pct > 0 && <del>{money(p.price)}</del>}             
                                    <b>{money(price)}</b>                   
                           {" "}
                        </div>
                                             {" "}
                        <button
                          className="add"
                          onClick={() => openProductOptions(p)}
                        >
                                                  Añadir <Plus size={15} />     
                                         {" "}
                        </button>
                                           {" "}
                      </article>
                    );
                  })}
                               {" "}
                </div>
              )}
                       {" "}
            </section>
          )}
          <section className="featured-collection" id="nueva-coleccion">
            <div className="featured-heading">
              <span>ESTILO PARA CADA DÍA</span>
              <h2>Nueva colección</h2>
              <small>{newCollectionProducts.length} productos</small>
            </div>

            {loading ? (
              <div className="grid">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div
                    className="product-skeleton"
                    key={`featured-skeleton-${i}`}
                  >
                    <div className="skeleton-image" />
                    <div className="skeleton-line" />
                    <div className="skeleton-line short" />
                  </div>
                ))}
              </div>
            ) : newCollectionProducts.length === 0 ? (
              <p className="empty">Próximamente tendremos novedades para ti.</p>
            ) : (
              <div className="grid">
                {newCollectionProducts.map((product, index) => {
                  const pct = activeDiscount(product);
                  const price = promoPrice(product.price, pct);

                  return (
                    <article className="product" key={`new-${product.id}`}>
                      <div className="photo">
                        {pct > 0 && <label className="sale">-{pct}%</label>}
                        {product.image_url ? (
                          <img
                            src={product.image_url}
                            alt={product.name}
                            loading={index < 2 ? "eager" : "lazy"}
                            decoding="async"
                            fetchPriority={index < 2 ? "high" : "auto"}
                            width="600"
                            height="700"
                            onClick={() => setImageViewer(product)}
                            style={{ cursor: "zoom-in" }}
                          />
                        ) : (
                          <div className="placeholder">DIVINAS</div>
                        )}
                        <button
                          className="quick"
                          onClick={() => openProductOptions(product)}
                        >
                          Seleccionar opciones
                        </button>
                      </div>
                      <h3>{product.name}</h3>
                      <small>{product.code}</small>
                      <div className="prices">
                        {pct > 0 && <del>{money(product.price)}</del>}
                        <b>{money(price)}</b>
                      </div>
                      <button
                        className="add"
                        onClick={() => openProductOptions(product)}
                      >
                        Añadir <Plus size={15} />
                      </button>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
                   {" "}
        </main>
      )}
           {" "}
      {!admin && page === "cart" && (
        <main className="checkout">
                   {" "}
          <button className="back" onClick={() => setPage("store")}>
                        <ArrowLeft /> Seguir comprando          {" "}
          </button>
                    <h1>Tu carrito</h1>         {" "}
          {!cart.length ? (
            <p>Tu carrito está vacío.</p>
          ) : (
            <div className="checkoutgrid">
                           {" "}
              <section>
                               {" "}
                {cart.map((x) => (
                  <div className="cartrow" key={x.key}>
                                       {" "}
                    <div className="cartimg">
                                           {" "}
                      {x.product.image_url && <img src={x.product.image_url} />}
                                         {" "}
                    </div>
                                       {" "}
                    <div>
                                            <b>{x.product.name}</b>             
                             {" "}
                      <p>
                                               {" "}
                        {money(
                          promoPrice(
                            x.product.price,

                            activeDiscount(x.product),
                          ),
                        )}
                                             {" "}
                      </p>
                                         {" "}
                    </div>
                                       {" "}
                    <div className="qty">
                                           {" "}
                      <button
                        onClick={() =>
                          setCart((c) =>
                            c.map((i) =>
                              i.key === x.key
                                ? { ...i, qty: Math.max(1, i.qty - 1) }
                                : i,
                            ),
                          )
                        }
                      >
                                                <Minus />                   
                         {" "}
                      </button>
                                            {x.qty}                     {" "}
                      <button
                        disabled={
                          !x.variant || x.qty >= Number(x.variant.stock || 0)
                        }
                        title="No hay más unidades disponibles"
                        onClick={() =>
                          setCart((c) =>
                            c.map((i) =>
                              i.key === x.key &&
                              i.qty < Number(i.variant?.stock || 0)
                                ? { ...i, qty: i.qty + 1 }
                                : i,
                            ),
                          )
                        }
                      >
                                                <Plus />                   
                         {" "}
                      </button>
                      <small>
                        Stock: {Math.max(0, Number(x.variant?.stock || 0))}
                      </small>
                                           {" "}
                      <button
                        onClick={() =>
                          setCart((c) => c.filter((i) => i.key !== x.key))
                        }
                      >
                                                <Trash2 />                   
                         {" "}
                      </button>
                                         {" "}
                    </div>
                                     {" "}
                  </div>
                ))}
                             {" "}
              </section>
                           {" "}
              <aside className="summary">
                                <h2>Resumen</h2>               {" "}
                <p>
                                    Subtotal <b>{money(subtotal)}</b>           
                     {" "}
                </p>
                               {" "}
                <p>
                                    IVA (0%) <b>$0.00</b>               {" "}
                </p>
                               {" "}
                <p>
                                    Total <b>{money(subtotal)}</b>             
                   {" "}
                </p>
                               {" "}
                <label>
                                    Nombres y apellidos                  {" "}
                  <input
                    required
                    value={customer.full_name}
                    onChange={(e) =>
                      setCustomer({ ...customer, full_name: e.target.value })
                    }
                  />
                                 {" "}
                </label>
                               {" "}
                <label>
                                    Número de teléfono / WhatsApp              
                     {" "}
                  <input
                    required
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="Ej. 0987654321"
                    value={customer.phone}
                    onChange={(e) =>
                      setCustomer({ ...customer, phone: e.target.value })
                    }
                  />
                                 {" "}
                </label>
                               {" "}
                <label>
                                    Ciudad                  {" "}
                  <input
                    required
                    value={customer.city}
                    onChange={(e) =>
                      setCustomer({ ...customer, city: e.target.value })
                    }
                  />
                                 {" "}
                </label>
                               {" "}
                <button className="primary" onClick={checkout}>
                                    Enviar proforma por WhatsApp ·{" "}
                  {money(subtotal)}               {" "}
                </button>
                               {" "}
                <small>
                                    Guardaremos tu proforma y te enviaremos a
                  WhatsApp para                   compartirla con DIVINAS
                  IMPORT. El envío o entrega se coordina                  
                  después.                {" "}
                </small>
                             {" "}
              </aside>
                         {" "}
            </div>
          )}
                 {" "}
        </main>
      )}
           {" "}
      {admin && (
        <div className="admin">
                   {" "}
          {sidebarOpen && (
            <div
              className="sidebarOverlay"
              onClick={() => setSidebarOpen(false)}
            />
          )}
          <aside className={`sidebar ${sidebarOpen ? "open" : ""}`}>
                        <h3>ADMINISTRACIÓN</h3>           {" "}
            {adminNav.map(([id, label, Icon]) => (
              <button
                className={page === id ? "active" : ""}
                onClick={() => {
                  setPage(id);
                  setSidebarOpen(false);
                }}
              >
                                <Icon size={17} />                {label}       
                     {" "}
              </button>
            ))}
                       {" "}
            <button
              className="logout"
              onClick={async () => {
                await supabase.auth.signOut();

                setUser(null);

                setAdmin(false);

                setPage("store");
              }}
            >
                            <LogOut /> Cerrar sesión            {" "}
            </button>
                     {" "}
          </aside>
                   {" "}
          <section className="admincontent">
                       {" "}
            <div className="adminhead">
                           {" "}
              <div>
                                <small>DIVINAS IMPORT / ADMIN</small>           
                   {" "}
                <h1>
                                   {" "}
                  {adminNav.find((x) => x[0] === page)?.[1] || "Administración"}
                                 {" "}
                </h1>
                             {" "}
              </div>
                           {" "}
              {message && <span className="notice">{message}</span>}         
               {" "}
            </div>
                       {" "}
            {page === "dashboard" && (
              <div className="dashboard">
                               {" "}
                <div className="dashboardWelcome">
                                   {" "}
                  <div>
                                        <span>PANEL DE CONTROL</span>           
                            <h2>¡Bienvenida a DIVINAS IMPORT!</h2>             
                          <p>Administra tu tienda y revisa su actividad.</p>   
                                 {" "}
                  </div>
                                   {" "}
                  <div className="dashboardDate">
                                        <small>FECHA ACTUAL</small>             
                         {" "}
                    <strong>
                                           {" "}
                      {new Date().toLocaleDateString("es-EC", {
                        day: "numeric",

                        month: "long",

                        year: "numeric",
                      })}
                                         {" "}
                    </strong>
                                     {" "}
                  </div>
                                 {" "}
                </div>
                               {" "}
                <div className="dashboardStats">
                                   {" "}
                  <div className="dashboardStat">
                                        <span>PRODUCTOS</span>                 
                      <strong>{products.length}</strong>                   {" "}
                    <small>Productos registrados</small>                 {" "}
                  </div>
                                   {" "}
                  <div className="dashboardStat">
                                        <span>CATEGORÍAS</span>                 
                      <strong>{categories.length}</strong>                   {" "}
                    <small>Categorías disponibles</small>                 {" "}
                  </div>
                                   {" "}
                  <div className="dashboardStat">
                                        <span>PROMOCIONES ACTIVAS</span>       
                                <strong>{discounts.length}</strong>             
                          <small>Promociones configuradas</small>               
                     {" "}
                  </div>
                                   {" "}
                  <div className="dashboardStat">
                                        <span>ARTÍCULOS EN CARRITO</span>       
                               {" "}
                    <strong>
                                           {" "}
                      {cart.reduce((total, item) => total + item.qty, 0)}       
                                 {" "}
                    </strong>
                                       {" "}
                    <small>Unidades en el carrito actual</small>               
                     {" "}
                  </div>
                                 {" "}
                </div>
                               {" "}
                <div className="dashboardBottom">
                                   {" "}
                  <div className="dashboardInfo">
                                        <h3>Gestión de tu tienda</h3>           
                           {" "}
                    <p>Accede rápidamente a las principales operaciones.</p>   
                                   {" "}
                    <div className="dashboardActions">
                                           {" "}
                      <button
                        onClick={() => {
                          setPage("products");
                          setSidebarOpen(false);
                        }}
                      >
                                                + Nuevo producto                
                             {" "}
                      </button>
                                           {" "}
                      <button
                        onClick={() => {
                          setPage("sales");
                          setSidebarOpen(false);
                        }}
                      >
                                                Ver ventas                    
                         {" "}
                      </button>
                                           {" "}
                      <button
                        onClick={() => {
                          setPage("inventory");
                          setSidebarOpen(false);
                        }}
                      >
                                                Consultar inventario            
                                 {" "}
                      </button>
                                           {" "}
                      <button
                        onClick={() => {
                          setPage("customers");
                          setSidebarOpen(false);
                        }}
                      >
                                                Ver clientes                    
                         {" "}
                      </button>
                                         {" "}
                    </div>
                                     {" "}
                  </div>
                                   {" "}
                  <div className="dashboardInfo dashboardSummary">
                                        <h3>Resumen general</h3>               
                       {" "}
                    <div>
                                            <span>Productos registrados</span> 
                                          <strong>{products.length}</strong>   
                                     {" "}
                    </div>
                                       {" "}
                    <div>
                                            <span>Categorías creadas</span>     
                                      <strong>{categories.length}</strong>     
                                   {" "}
                    </div>
                                       {" "}
                    <div>
                                            <span>Promociones activas</span>   
                                        <strong>{discounts.length}</strong>     
                                   {" "}
                    </div>
                                     {" "}
                  </div>
                                 {" "}
                </div>
                             {" "}
              </div>
            )}
                       {" "}
            {page === "products" && (
              <>
                <div
                  className="product-admin-toolbar"
                  style={{
                    display: "flex",
                    gap: 12,
                    flexWrap: "wrap",
                    margin: "14px 0",
                  }}
                >
                  <input
                    type="search"
                    placeholder="Buscar por código o nombre..."
                    value={adminProductSearch}
                    onChange={(e) => setAdminProductSearch(e.target.value)}
                    style={{ flex: "1 1 240px", minWidth: 0 }}
                  />
                  <select
                    value={adminProductCategory}
                    onChange={(e) => setAdminProductCategory(e.target.value)}
                    style={{ flex: "1 1 200px", minWidth: 0 }}
                  >
                    <option value="">Todas las categorías</option>
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                  <button
                    className="primary"
                    onClick={() => {
                      setEdit(null);
                      setVariantStockEdits({});
                      setForm({
                        name: "",
                        code: "",
                        description: "",
                        category: categories[0]?.name || "",
                        price: "",
                        image_url: "",
                        is_new_collection: false,
                        sizes: "S,M,L",
                        colors: "Negro,Blanco",
                        stock: "0",
                      });
                      setModal(true);
                    }}
                  >
                    <Plus /> Nuevo producto
                  </button>
                </div>
                <small>
                  {adminFilteredProducts.length} productos encontrados
                </small>
                <div className="table">
                  <div className="tr th">
                    <span>Producto</span>
                    <span>Código</span>
                    <span>Categoría</span>
                    <span>Precio</span>
                    <span>Acciones</span>
                  </div>
                  {adminFilteredProducts.map((p) => (
                    <div className="tr" key={p.id}>
                      <span>{p.name}</span>
                      <span>{p.code}</span>
                      <span>
                        {p.categories?.name ||
                          categories.find((c) => c.id === p.category_id)
                            ?.name ||
                          "—"}
                      </span>
                      <span>{money(p.price)}</span>
                      <button
                        onClick={() => {
                          const productVariants = variants.filter(
                            (v) => String(v.product_id) === String(p.id),
                          );
                          const uniqueSizes = [
                            ...new Set(
                              productVariants
                                .map((v) => v.size)
                                .filter(Boolean),
                            ),
                          ];
                          const uniqueColors = [
                            ...new Set(
                              productVariants
                                .map((v) => v.color)
                                .filter(Boolean),
                            ),
                          ];
                          const totalStock = productVariants.reduce(
                            (total, v) =>
                              total + Math.max(0, Number(v.stock) || 0),
                            0,
                          );
                          setEdit(p);
                          setVariantStockEdits(
                            Object.fromEntries(
                              productVariants.map((v) => [
                                String(v.id),
                                String(Math.max(0, Number(v.stock) || 0)),
                              ]),
                            ),
                          );
                          setForm({
                            name: p.name || "",
                            code: p.code || "",
                            description: p.description || "",
                            category:
                              p.categories?.name ||
                              categories.find((c) => c.id === p.category_id)
                                ?.name ||
                              categories[0]?.name ||
                              "",
                            price: String(p.price ?? ""),
                            image_url: p.image_url || "",
                            is_new_collection: p.is_new_collection ?? false,
                            sizes: uniqueSizes.join(",") || "Única",
                            colors: uniqueColors.join(",") || "Único",
                            stock: String(totalStock),
                          });
                          setModal(true);
                        }}
                      >
                        Editar
                      </button>
                    </div>
                  ))}
                  {adminFilteredProducts.length === 0 && (
                    <p className="empty">
                      No se encontraron productos con esos criterios.
                    </p>
                  )}
                </div>
              </>
            )}
            {page === "categories" && <Categories onCategoriesChange={load} />}
            {page === "liquidation" && <Liquidation onProductsChange={load} />} 
                     {" "}
            {page === "discounts" && (
              <div className="panel">
                <h2>
                  {editingDiscountId
                    ? "Editar descuento"
                    : "Crear descuento por categoría"}
                </h2>

                <form onSubmit={createDiscount} className="formgrid">
                  <label>
                    Nombre
                    <input
                      required
                      value={discountForm.name}
                      onChange={(e) =>
                        setDiscountForm({
                          ...discountForm,
                          name: e.target.value,
                        })
                      }
                    />
                  </label>

                  <label>
                    Categoría
                    <select
                      required
                      value={discountForm.category_id}
                      onChange={(e) =>
                        setDiscountForm({
                          ...discountForm,
                          category_id: e.target.value,
                        })
                      }
                    >
                      <option value="">Selecciona</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label>
                    Porcentaje
                    <select
                      value={discountForm.percentage}
                      onChange={(e) =>
                        setDiscountForm({
                          ...discountForm,
                          percentage: e.target.value,
                        })
                      }
                    >
                      {[10, 15, 20, 25].map((x) => (
                        <option key={x} value={x}>
                          {x.name}%
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="discountFormActions">
                    <button className="primary" type="submit">
                      {editingDiscountId
                        ? "Guardar cambios"
                        : "Publicar descuento"}
                    </button>
                    {editingDiscountId && (
                      <button
                        type="button"
                        className="discountCancel"
                        onClick={cancelDiscountEdit}
                      >
                        Cancelar
                      </button>
                    )}
                  </div>
                </form>

                <h3>Gestión de descuentos</h3>

                <div className="discountList">
                  {discounts.length === 0 ? (
                    <p>No hay descuentos registrados.</p>
                  ) : (
                    discounts.map((d) => (
                      <div className="discountItem" key={d.id}>
                        <div className="discountInfo">
                          <strong>{d.name}</strong>
                          <p>
                            {categories.find((c) => c.id === d.category_id)
                              ?.name || "Categoría"}{" "}
                            · {d.percentage}%
                          </p>
                          <span
                            className={
                              d.is_active
                                ? "discountStatus discountActive"
                                : "discountStatus discountInactive"
                            }
                          >
                            {d.is_active ? "Activo" : "Deshabilitado"}
                          </span>
                        </div>

                        <div className="discountActions">
                          <button
                            type="button"
                            className="discountEdit"
                            onClick={() => editDiscount(d)}
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            className={
                              d.is_active ? "discountDisable" : "discountEnable"
                            }
                            onClick={() => toggleDiscount(d)}
                          >
                            {d.is_active ? "Deshabilitar" : "Habilitar"}
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
                        {page === "customers" && <Customers />}           {" "}
            {page === "proformas" && (
              <Proformas
                products={products}
                discounts={discounts}
                variants={variants}
                recoveryDraft={recoveryDraft}
                onRecoveryDraftConsumed={() => setRecoveryDraft(null)}
                onConfirmSale={confirmSale}
              />
            )}
            {page === "layaways" && (
              <Layaways
                products={products}
                productVariants={variants}
                onRecoverProforma={(draft) => {
                  setRecoveryDraft(draft);
                  setPage("proformas");
                  setSidebarOpen(false);
                }}
              />
            )}
                        {page === "sales" && <Sales />}           {" "}
            {page === "inventory" && <Inventory />}           {" "}
            {page === "users" && <Userss />}         {" "}
          </section>
                 {" "}
        </div>
      )}
           {" "}
      {imageViewer && (
        <div className="storeImageOverlay" onClick={() => setImageViewer(null)}>
          <button
            type="button"
            className="storeImageClose"
            onClick={() => setImageViewer(null)}
          >
            ×
          </button>
          <img
            src={imageViewer.image_url}
            alt={imageViewer.name}
            onClick={(e) => e.stopPropagation()}
          />
          <span>{imageViewer.name}</span>
        </div>
      )}
      {optionProduct && (
        <div
          className="storeOptionsOverlay"
          onClick={() => setOptionProduct(null)}
        >
          <section
            className="storeOptionsModal"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="storeOptionsClose"
              onClick={() => setOptionProduct(null)}
            >
              ×
            </button>
            <div className="storeOptionsProduct">
              {optionProduct.image_url && (
                <img src={optionProduct.image_url} alt={optionProduct.name} />
              )}
              <div>
                <small>{optionProduct.code}</small>
                <h2>{optionProduct.name}</h2>
                <strong>
                  {money(
                    promoPrice(
                      optionProduct.price,
                      activeDiscount(optionProduct),
                    ),
                  )}
                </strong>
              </div>
            </div>
            <label className="storeOptionField">
              Modelo, color y talla
              <select
                value={selectedVariantId}
                onChange={(e) => {
                  setSelectedVariantId(e.target.value);
                  setSelectedQty(1);
                }}
              >
                {variants
                  .filter(
                    (v) =>
                      v.product_id === optionProduct.id && Number(v.stock) > 0,
                  )
                  .map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.sku || "Modelo"} · {v.color || "Sin color"} · Talla{" "}
                      {v.size || "Única"} · Stock: {Number(v.stock || 0)}
                    </option>
                  ))}
              </select>
            </label>
            {selectedVariant ? (
              <>
                <div className="storeVariantInfo">
                  <span>
                    Modelo: <b>{selectedVariant.sku || selectedVariant.id}</b>
                  </span>
                  <span>
                    Color: <b>{selectedVariant.color || "No especificado"}</b>
                  </span>
                  <span>
                    Talla: <b>{selectedVariant.size || "Única"}</b>
                  </span>
                  <span>
                    Disponible: <b>{selectedStock}</b>
                  </span>
                </div>
                {remainingSelectedStock > 0 ? (
                  <label className="storeOptionField">
                    Cantidad
                    <div className="storeQtySelector">
                      <button
                        type="button"
                        disabled={selectedQty <= 1}
                        onClick={() =>
                          setSelectedQty((q) => Math.max(1, q - 1))
                        }
                      >
                        <Minus size={16} />
                      </button>
                      <input
                        type="number"
                        min="1"
                        max={remainingSelectedStock}
                        value={selectedQty}
                        onChange={(e) => {
                          const value = Number(e.target.value);
                          setSelectedQty(
                            Math.min(
                              remainingSelectedStock,
                              Math.max(1, Number.isFinite(value) ? value : 1),
                            ),
                          );
                        }}
                      />
                      <button
                        type="button"
                        disabled={selectedQty >= remainingSelectedStock}
                        onClick={() =>
                          setSelectedQty((q) =>
                            Math.min(remainingSelectedStock, q + 1),
                          )
                        }
                      >
                        <Plus size={16} />
                      </button>
                    </div>
                  </label>
                ) : (
                  <p className="storeOutOfStock">
                    Agotado para esta combinación.
                  </p>
                )}
              </>
            ) : (
              <p className="storeOutOfStock">
                Este producto no tiene variantes registradas.
              </p>
            )}
            <button
              type="button"
              className="storeOptionsAdd"
              disabled={!selectedVariant || remainingSelectedStock < 1}
              onClick={addSelectedToCart}
            >
              Agregar al carrito
            </button>
            <small className="storeStockNote">
              La proforma no reserva ni descuenta inventario. El stock se valida
              nuevamente al confirmar la venta.
            </small>
          </section>
        </div>
      )}
      {modal && (
        <div className="overlay">
                   {" "}
          <form className="modal" onSubmit={saveProduct}>
                       {" "}
            <button
              type="button"
              className="close"
              onClick={() => setModal(false)}
            >
                            ×            {" "}
            </button>
                        <h2>{edit ? "Editar producto" : "Nuevo producto"}</h2> 
                     {" "}
            <label>
                            Nombre              {" "}
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
                         {" "}
            </label>
                       {" "}
            <label>
                            Código              {" "}
              <input
                required
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
              />
                         {" "}
            </label>
                       {" "}
            <label>
                            Descripción              {" "}
              <textarea
                value={form.description}
                onChange={(e) =>
                  setForm({ ...form, description: e.target.value })
                }
              />
                         {" "}
            </label>
                       {" "}
            <label>
                            Categoría              {" "}
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                               {" "}
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
                             {" "}
              </select>
                         {" "}
            </label>
                       {" "}
            <label>
              Precio  {" "}
              <input
                required
                type="number"
                step=".01"
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
              />
                         {" "}
            </label>
            <label>
              <input
                type="checkbox"
                checked={!!form.is_new_collection}
                onChange={(e) =>
                  setForm({
                    ...form,
                    is_new_collection: e.target.checked,
                  })
                }
              />
              Incluir en Nueva colección
            </label>
                       {" "}
            <label>
                            Foto del producto              {" "}
              <input
                type="file"
                accept="image/*"
                onChange={(e) => uploadPhoto(e.target.files[0])}
              />
                         {" "}
            </label>
                       {" "}
            {form.image_url && <img className="preview" src={form.image_url} />}
                       {" "}
            <label>
                            Tallas separadas por coma              {" "}
              <input
                value={form.sizes}
                onChange={(e) => setForm({ ...form, sizes: e.target.value })}
              />
                         {" "}
            </label>
                       {" "}
            <label>
                            Colores separados por coma              {" "}
              <input
                value={form.colors}
                onChange={(e) => setForm({ ...form, colors: e.target.value })}
              />
                         {" "}
            </label>
                       {" "}
            {!edit ? (
              <label>
                Stock inicial por combinación
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={form.stock}
                  onChange={(e) => setForm({ ...form, stock: e.target.value })}
                />
                <small>
                  Esta cantidad se asignará a cada combinación de talla y color
                  creada.
                </small>
              </label>
            ) : (
              <section
                className="variant-stock-editor"
                style={{ display: "grid", gap: 10, marginTop: 8 }}
              >
                <h3>Stock por talla y color</h3>
                <p>
                  Modifica individualmente las existencias guardadas en
                  product_variants. Las combinaciones nuevas se crearán con
                  stock 0.
                </p>
                {variants
                  .filter(
                    (variant) => String(variant.product_id) === String(edit.id),
                  )
                  .map((variant) => (
                    <label
                      key={variant.id}
                      className="variant-stock-row"
                      style={{
                        display: "grid",
                        gridTemplateColumns: "1fr 110px",
                        alignItems: "center",
                        gap: 12,
                      }}
                    >
                      <span>
                        {variant.size || "Única"} / {variant.color || "Único"}
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={
                          variantStockEdits[String(variant.id)] ??
                          String(variant.stock ?? 0)
                        }
                        onChange={(e) =>
                          setVariantStockEdits((current) => ({
                            ...current,
                            [String(variant.id)]: e.target.value,
                          }))
                        }
                      />
                    </label>
                  ))}
                {variants.filter(
                  (variant) => String(variant.product_id) === String(edit.id),
                ).length === 0 && (
                  <small>
                    Este producto no tiene variantes registradas. No se puede
                    editar stock hasta crear sus combinaciones.
                  </small>
                )}
              </section>
            )}
                        <button className="primary">Guardar producto</button>   
                 {" "}
          </form>
                 {" "}
        </div>
      )}
         {" "}
    </div>
  );
}

export default App;
