-- DIVINAS IMPORT: campos independientes para liquidación por producto.
-- Ejecutar una sola vez en Supabase SQL Editor antes de desplegar el frontend.
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS is_on_sale boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS sale_discount_percent numeric(5,2) NOT NULL DEFAULT 0;

ALTER TABLE public.products
  DROP CONSTRAINT IF EXISTS products_sale_discount_percent_check;

ALTER TABLE public.products
  ADD CONSTRAINT products_sale_discount_percent_check
  CHECK (sale_discount_percent >= 0 AND sale_discount_percent < 100);

COMMENT ON COLUMN public.products.is_on_sale IS 'Indica si el producto participa en Liquidación de Divinas Import.';
COMMENT ON COLUMN public.products.sale_discount_percent IS 'Porcentaje de descuento propio de liquidación; no modifica el precio original.';
