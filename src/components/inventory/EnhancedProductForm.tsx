import { useMemo, useState } from 'react'
import { Edit, Plus, Trash2, Loader2, Percent } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { ProductImageManager } from './ProductImageManager'
import type { InventoryUnit, ProductCategory, ProductPayload, ProductVariant } from '@/types/inventory'
import { baseUnitForCategory, compatibleConsumptionUnits, labelForUnit, purchaseToStockQuantity, unitCategories, unitsForCategory } from '@/lib/inventory-units'
import SearchableSelect from '@/components/filters/SearchableSelect'

interface EnhancedProductFormProps {
  form: ProductPayload
  hasBranchAccess: boolean
  setForm: (form: ProductPayload | ((prev: ProductPayload) => ProductPayload)) => void
  error: string
  categories: ProductCategory[]
  brands: { id: string; name: string }[]
  brandName: string
  setBrandName: (value: string) => void
  salons: { id: string; name: string; city?: string; parentId?: string | null }[]
  branches: { id: string; name: string; city?: string; parentId?: string | null }[]
  saving: boolean
  onSubmit: () => void
  onBack: () => void
  isEditing?: boolean
  loadingProduct?: boolean
  productLoadError?: string
  categoriesLoading?: boolean
  fieldErrors?: Record<string, string>
  onFieldChange?: () => void
  onRetryProduct?: () => void
}

const emptyVariant: ProductVariant = { name: '', sku: '', barcode: '', costPrice: 0, mrp: 0, sellingPrice: 0, stock: 0, reorderLevel: 0, automaticConsumptionEnabled: false, lowStockNotificationsEnabled: true }

function money(value: unknown) {
  return `₹${Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export function EnhancedProductForm(props: EnhancedProductFormProps) {
  const [expandedVariant, setExpandedVariant] = useState<number | null>(0)
  const categories = useMemo(() => props.categories || [], [props.categories])
  const selectedCategory = categories.find((category) => category.id === props.form.categoryId)
  const rootCategoryId = selectedCategory?.parentId || selectedCategory?.id || ''
  const subcategories = categories.filter((category) => category.parentId === rootCategoryId)
  const rootCategories = categories.filter((category) => !category.parentId)
  const gstEnabled = Number(props.form.gstRate) > 0

  const update = (field: keyof ProductPayload, value: unknown) => {
    props.onFieldChange?.()
    props.setForm((current) => ({ ...current, [field]: value }))
  }

  const updateVariant = (index: number, field: keyof ProductVariant, value: unknown) => {
    props.onFieldChange?.()
    props.setForm((current) => ({
      ...current,
      variants: current.variants.map((variant, variantIndex) =>
        variantIndex === index ? { ...variant, [field]: value } : variant
      ),
    }))
  }

  const updateVariantCategory = (index: number, category: ProductVariant['unitCategory']) => {
    if (!category) return
    props.onFieldChange?.()
    const baseUnit = baseUnitForCategory(category)
    props.setForm((current) => ({
      ...current,
      variants: current.variants.map((variant, variantIndex) =>
        variantIndex === index
          ? {
            ...variant,
            unitCategory: category,
            baseUnit,
            purchaseUnit: baseUnit,
            stockUnit: baseUnit,
            packageSize: undefined,
            defaultConsumptionUnit: variant.defaultConsumptionQuantity ? baseUnit : undefined,
          }
          : variant,
      ),
    }))
  }

  const addVariant = () => {
    props.onFieldChange?.()
    props.setForm((current) => ({
      ...current,
      variants: [...current.variants, { ...emptyVariant }],
    }))
  }

  const removeVariant = (index: number) => {
    if (props.form.variants.length === 1) {
      toast.error('At least one variant is required.')
      return
    }
    props.onFieldChange?.()
    props.setForm((current) => ({
      ...current,
      variants: current.variants.filter((_, idx) => idx !== index),
    }))
  }

  if (props.loadingProduct) {
    return <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6 lg:p-8" aria-busy="true">
      <div className="h-10 w-1/2 animate-pulse rounded bg-muted" />
      <div className="h-56 animate-pulse rounded-xl bg-muted" />
      <div className="h-56 animate-pulse rounded-xl bg-muted" />
    </div>
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 pb-28 sm:p-6 sm:pb-28 lg:p-8 lg:pb-28">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-primary">{props.isEditing ? 'Inventory · Edit' : 'Inventory · New product'}</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">{props.isEditing ? 'Edit product' : 'Add product'}</h1>
          <p className="text-muted-foreground mt-1">Create a salon product with images, variants, and tax information.</p>
        </div>
        <Button variant="outline" onClick={props.onBack} disabled={props.saving}>
          Back
        </Button>
      </div>

      {props.productLoadError && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
        <p>{props.productLoadError}</p>
        {props.onRetryProduct && <Button type="button" size="sm" variant="outline" onClick={props.onRetryProduct}>Retry loading product</Button>}
      </div>}
      {props.error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{props.error}</p>}

      {/* Basic Information */}
      <section className="space-y-5 rounded-xl border bg-card p-4 shadow-sm sm:p-6">
        <div><h2 className="text-lg font-semibold">Basic information</h2><p className="mt-1 text-sm text-muted-foreground">Product identity, category and customer-facing details.</p></div>
        <div className="grid gap-4 md:grid-cols-2">
          <label className="space-y-1">
            <Label htmlFor="product-name">Product name <span className="text-destructive">*</span></Label>
            <Input id="product-name" value={props.form.name} onChange={(e) => update('name', e.target.value)} placeholder="Enter product name" aria-invalid={Boolean(props.fieldErrors?.name)} />
            {props.fieldErrors?.name && <p className="text-xs text-destructive">{props.fieldErrors.name}</p>}
          </label>

          <label className="space-y-1">
            <Label htmlFor="product-type">Product type <span className="text-destructive">*</span></Label>
            <select
              id="product-type"
              className="h-10 w-full rounded-md border bg-background px-3"
              value={props.form.productType}
              onChange={(e) => update('productType', e.target.value)}
              aria-invalid={Boolean(props.fieldErrors?.productType)}
              disabled={props.saving}
            >
              <option value="RETAIL">Retail</option>
              <option value="CONSUMABLE">Consumable</option>
              <option value="BOTH">Retail and consumable</option>
              <option value="PROFESSIONAL">Professional</option>
              <option value="SERVICE_PRODUCT">Service Product</option>
              <option value="OTHER">Other</option>
            </select>
            {props.fieldErrors?.productType && <p className="text-xs text-destructive">{props.fieldErrors.productType}</p>}
          </label>

          <div className="space-y-2">
            <SearchableSelect
              label="Category *"
              value={rootCategoryId}
              options={rootCategories.map(({ id, name }) => ({ id, name }))}
              queryKey={['inventory-product-form-categories']}
              onChange={(value) => {
                const nextSubcategories = categories.filter((category) => category.parentId === value)
                update('categoryId', nextSubcategories.length ? '' : value)
              }}
              disabled={props.saving}
              loading={props.categoriesLoading}
              placeholder="Search categories..."
              allLabel="Select category"
            />
            {subcategories.length > 0 && (
              <SearchableSelect
                label="Subcategory"
                value={selectedCategory?.parentId === rootCategoryId ? selectedCategory.id : ''}
                options={subcategories.map(({ id, name }) => ({ id, name }))}
                queryKey={['inventory-product-form-subcategories', rootCategoryId]}
                onChange={(value) => update('categoryId', value || rootCategoryId)}
                disabled={props.saving}
                placeholder="Search subcategories..."
                allLabel="Use main category"
              />
            )}
            {props.fieldErrors?.categoryId && <p className="text-xs text-destructive">{props.fieldErrors.categoryId}</p>}
          </div>

          <label className="space-y-1">
            <Label htmlFor="product-brand">Brand</Label>
            <Input
              id="product-brand"
              list="inventory-brands"
              placeholder="Enter or select brand name"
              value={props.brandName}
              onChange={(e) => props.setBrandName(e.target.value)}
            />
            <datalist id="inventory-brands">
              {props.brands.map((brand) => (
                <option key={brand.id} value={brand.name} />
              ))}
            </datalist>
          </label>

          <label className="space-y-1">
            <Label htmlFor="product-supplier">Supplier</Label>
            <Input
              id="product-supplier"
              value={props.form.supplier || ''}
              onChange={(e) => update('supplier', e.target.value)}
              placeholder="Supplier name"
            />
          </label>

          <label className="space-y-1">
            <Label htmlFor="product-expiry">Expiry date</Label>
            <Input
              id="product-expiry"
              type="date"
              value={props.form.expiryDate?.slice(0, 10) || ''}
              onChange={(e) => update('expiryDate', e.target.value || undefined)}
            />
          </label>
        </div>

        <label className="block space-y-1">
          <Label htmlFor="product-description">Description</Label>
          <Textarea
            id="product-description"
            className="min-h-24"
            value={props.form.description || ''}
            onChange={(e) => update('description', e.target.value)}
            placeholder="Detailed product description..."
          />
        </label>

        <label className="block space-y-1">
          <Label htmlFor="product-short-description">Short description</Label>
          <Input
            id="product-short-description"
            value={props.form.shortDescription || ''}
            onChange={(e) => update('shortDescription', e.target.value)}
            placeholder="Brief description (max 100 characters)"
            maxLength={100}
          />
        </label>
      </section>

      {/* Salon & Branch */}
      <section className="space-y-5 rounded-xl border bg-card p-4 shadow-sm sm:p-6">
        <div><h2 className="text-lg font-semibold">{props.hasBranchAccess ? 'Salon & branch' : 'Salon'}</h2><p className="mt-1 text-sm text-muted-foreground">Choose where this product belongs.</p></div>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1">
            <SearchableSelect
              label="Salon *"
              value={props.form.salonId}
              options={props.salons}
              queryKey={['inventory-product-form-salons']}
              onChange={(value) => {
                props.onFieldChange?.()
                props.setForm((current) => ({ ...current, salonId: value, branchId: undefined }))
              }}
              disabled={props.saving}
              placeholder="Search salons..."
              allLabel="Select salon"
            />
            {props.fieldErrors?.salonId && <p className="text-xs text-destructive">{props.fieldErrors.salonId}</p>}
          </div>

          {props.hasBranchAccess && <div>
            <SearchableSelect
              label="Branch (optional)"
              value={props.form.branchId || ''}
              options={props.branches}
              queryKey={['inventory-product-form-branches', props.form.salonId]}
              onChange={(value) => update('branchId', value || undefined)}
              disabled={!props.form.salonId || props.saving}
              placeholder="Search branches..."
              allLabel="Salon-level product"
            />
          </div>}
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <label className="space-y-1">
            <Label htmlFor="product-status">Product status</Label>
            <select id="product-status" className="h-10 w-full rounded-md border bg-background px-3" value={props.form.status || 'DRAFT'} onChange={(event) => update('status', event.target.value)} disabled={props.saving}>
              <option value="DRAFT">Draft</option><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option><option value="ARCHIVED">Archived</option>
            </select>
          </label>
          {!props.isEditing ? <label className="space-y-1">
            <Label htmlFor="product-listing-status">Initial listing status</Label>
            <select id="product-listing-status" className="h-10 w-full rounded-md border bg-background px-3" value={props.form.listingStatus || 'PENDING'} onChange={(event) => update('listingStatus', event.target.value)} disabled={props.saving}>
              <option value="PENDING">Pending approval</option><option value="ACTIVE">Active</option>
            </select>
            <span className="block text-xs text-muted-foreground">Listing approval is set during creation; existing approval status is preserved on edits.</span>
          </label> : <div className="space-y-1">
            <Label>Listing approval</Label>
            <div className="flex h-10 items-center rounded-md border bg-muted/40 px-3 text-sm text-muted-foreground">{props.form.listingStatus || 'Not set'}</div>
          </div>}
        </div>
      </section>

      {/* Tax & Stock Information */}
      <section className="space-y-5 rounded-xl border bg-card p-4 shadow-sm sm:p-6">
        <div><h2 className="text-lg font-semibold">Tax configuration</h2><p className="mt-1 text-sm text-muted-foreground">GST values are sent through the existing product API.</p></div>
        <label className="flex items-center gap-3 rounded-lg border p-3 text-sm">
          <input type="checkbox" checked={gstEnabled} onChange={(event) => update('gstRate', event.target.checked ? (gstEnabled ? props.form.gstRate : 18) : 0)} disabled={props.saving} className="h-4 w-4 accent-primary" />
          <span><strong>GST applicable</strong><span className="mt-0.5 block text-xs text-muted-foreground">Turn off to save the product with a 0% GST rate.</span></span>
        </label>
        {gstEnabled && <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1">
            <Label htmlFor="product-gst-rate">GST rate (%) <span className="text-destructive">*</span></Label>
            <select id="product-gst-rate" className="h-10 w-full rounded-md border bg-background px-3" value={String(props.form.gstRate)} onChange={(event) => update('gstRate', Number(event.target.value))} disabled={props.saving}>
              {[5, 12, 18, 28].map((rate) => <option key={rate} value={rate}>{rate}%</option>)}
              {[5, 12, 18, 28].includes(Number(props.form.gstRate)) ? null : <option value={props.form.gstRate}>{props.form.gstRate}% (current)</option>}
            </select>
            {props.fieldErrors?.gstRate && <p className="text-xs text-destructive">{props.fieldErrors.gstRate}</p>}
          </label>
          <label className="space-y-1">
            <Label htmlFor="product-hsn">HSN code</Label>
            <Input id="product-hsn" value={props.form.hsnCode || ''} onChange={(e) => update('hsnCode', e.target.value)} placeholder="HSN code" disabled={props.saving} />
          </label>
        </div>}
        {props.isEditing && <p className="text-xs text-muted-foreground">Available stock is read-only here. Use Inventory → Stock to adjust quantities; editing product details will not reset stock.</p>}
      </section>

      <section className="space-y-5 rounded-xl border bg-card p-4 shadow-sm sm:p-6">
          <div><h2 className="text-lg font-semibold">Product images</h2><p className="mt-1 text-sm text-muted-foreground">Add clear images to help identify the product.</p></div>
          <ProductImageManager
            productId={undefined}
            images={props.form.images || []}
            onImagesChange={(images) => update('images', images)}
            onUploadComplete={(images) => {
              props.setForm((current) => ({
                ...current,
                images: [
                  ...(current.images || []),
                  ...images.map((image, index) => ({
                    id: `${Date.now()}-${index}-${image.filename}`,
                    url: image.url,
                    altText: '',
                    sortOrder: (current.images || []).length + index,
                    isPrimary: (current.images || []).length === 0 && index === 0,
                  })),
                ],
              }))
            }}
            disabled={props.saving}
          />
      </section>

      {/* Variants */}
      <section className="space-y-5 rounded-xl border bg-card p-4 shadow-sm sm:p-6">
        <div className="flex items-center justify-between">
          <div><h2 className="text-lg font-semibold">Product variants</h2><p className="mt-1 text-sm text-muted-foreground">SKU, prices, package units and stock thresholds.</p></div>
          <Button size="sm" variant="outline" onClick={addVariant} disabled={props.saving}>
            <Plus className="h-4 w-4 mr-2" />
            Add Variant
          </Button>
        </div>
        {props.fieldErrors?.variants && <p className="text-sm text-destructive">{props.fieldErrors.variants}</p>}

        <div className="space-y-4">
          {props.form.variants.map((variant, idx) => (
            <div
              key={idx}
              className="space-y-3 rounded-lg border p-4 transition-colors hover:bg-muted/30"
              onClick={() => setExpandedVariant(expandedVariant === idx ? null : idx)}
            >
              {/* Collapsed View */}
              <div className="flex items-center justify-between">
                <div className="flex-1">
                  <p className="font-semibold">
                    {variant.name ? `Variant: ${variant.name}` : 'Default Variant'}
                  </p>
                  <p className="text-sm text-muted-foreground">{variant.sku} • {money(variant.sellingPrice)}</p>
                </div>
                <div className="flex gap-2">
                  {idx > 0 && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={(e) => {
                        e.stopPropagation()
                        removeVariant(idx)
                      }}
                      disabled={props.saving}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>

              {/* Expanded View */}
              {expandedVariant === idx && (
                <div className="pt-4 border-t space-y-3">
                  {(() => {
                    const consumptionUnits = compatibleConsumptionUnits(variant)
                    const stockUnitLabel = variant.stockUnit === 'CUSTOM'
                      ? variant.customUnitName || 'custom'
                      : labelForUnit(variant.stockUnit || variant.purchaseUnit)
                    return (
                      <div className="space-y-3 rounded-lg border bg-muted/20 p-4" onClick={(event) => event.stopPropagation()}>
                        <div>
                          <h3 className="font-medium">Consumption Settings</h3>
                          <p className="text-xs text-muted-foreground">Set product-level usage that the backend applies automatically when a service is completed.</p>
                        </div>
                        <label className="flex items-start gap-3 rounded-md bg-background p-3 text-sm">
                          <input
                            type="checkbox"
                            checked={variant.automaticConsumptionEnabled ?? Boolean(variant.defaultConsumptionQuantity && variant.defaultConsumptionUnit)}
                            onChange={(event) => updateVariant(idx, 'automaticConsumptionEnabled', event.target.checked)}
                            disabled={props.saving}
                            className="mt-1"
                          />
                          <span><strong>Enable automatic consumption</strong><span className="mt-1 block text-xs text-muted-foreground">Deduct the default quantity once when a booking is completed.</span></span>
                        </label>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div className="rounded-md border bg-background p-3 text-sm">
                            <span className="text-muted-foreground">Available stock</span>
                            <p className="mt-1 font-semibold">{Number(variant.stock || 0).toLocaleString()} {stockUnitLabel}</p>
                          </div>
                          <label className="space-y-1 text-sm">
                            <Label>Minimum stock alert</Label>
                            <div className="flex items-center gap-2">
                              <Input
                                type="number"
                                min="0"
                                step="0.001"
                                value={variant.reorderLevel ?? 0}
                                onChange={(event) => updateVariant(idx, 'reorderLevel', event.target.value === '' ? 0 : Number(event.target.value))}
                                disabled={props.saving}
                              />
                              <select aria-label="Minimum stock alert unit" className="h-10 w-28 rounded-md border bg-muted px-2 text-sm" value={stockUnitLabel} disabled>
                                <option value={stockUnitLabel}>{stockUnitLabel || 'Unit'}</option>
                              </select>
                            </div>
                            <span className="text-xs text-muted-foreground">Show a low-stock alert at or below this stock level.</span>
                          </label>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="space-y-1 text-sm">
                            <Label>Default consumption per customer</Label>
                            <Input
                              type="number"
                              min="0.000001"
                              step="0.001"
                              value={variant.defaultConsumptionQuantity ?? ''}
                              onChange={(event) => {
                                const value = event.target.value
                                updateVariant(idx, 'defaultConsumptionQuantity', value === '' ? undefined : Number(value))
                              }}
                              disabled={props.saving || !(variant.automaticConsumptionEnabled ?? Boolean(variant.defaultConsumptionQuantity && variant.defaultConsumptionUnit))}
                            />
                          </label>
                          <label className="space-y-1 text-sm">
                            <Label>Consumption unit</Label>
                            <select
                              className="h-10 w-full rounded-md border bg-background px-3"
                              value={variant.defaultConsumptionUnit || ''}
                              onChange={(event) => updateVariant(idx, 'defaultConsumptionUnit', event.target.value as InventoryUnit || undefined)}
                              disabled={props.saving || !(variant.automaticConsumptionEnabled ?? Boolean(variant.defaultConsumptionQuantity && variant.defaultConsumptionUnit))}
                            >
                              <option value="">Select unit</option>
                              {consumptionUnits.map((unit) => <option key={unit} value={unit}>{labelForUnit(unit)}</option>)}
                            </select>
                          </label>
                        </div>
                        <p className="text-xs text-muted-foreground">Consumption and alert units must be compatible with this product's configured stock unit.</p>
                        {(variant.stockUnit === 'CUSTOM' || variant.defaultConsumptionUnit === 'CUSTOM') && (
                          <label className="block space-y-1 text-sm">
                            <Label>Custom unit name *</Label>
                            <Input
                              value={variant.customUnitName || ''}
                              onChange={(event) => updateVariant(idx, 'customUnitName', event.target.value)}
                              placeholder="e.g. sachet"
                              maxLength={80}
                              disabled={props.saving}
                            />
                          </label>
                        )}
                      </div>
                    )
                  })()}
                  <div className="grid gap-3 md:grid-cols-2">
                    <label className="space-y-1">
                      <Label className="text-xs">Variant Name</Label>
                      <Input
                        value={variant.name}
                        onChange={(e) => updateVariant(idx, 'name', e.target.value)}
                        placeholder="e.g., Large, Premium, etc."
                        onClick={(e) => e.stopPropagation()}
                        disabled={props.saving}
                      />
                    </label>

                    <label className="space-y-1">
                      <Label className="text-xs">SKU *</Label>
                      <Input
                        value={variant.sku}
                        onChange={(e) => updateVariant(idx, 'sku', e.target.value)}
                        placeholder="Stock Keeping Unit"
                        onClick={(e) => e.stopPropagation()}
                        disabled={props.saving}
                        aria-invalid={Boolean(props.fieldErrors?.[`variants.${idx}.sku`])}
                      />
                      {props.fieldErrors?.[`variants.${idx}.sku`] && <span className="block text-xs text-destructive">{props.fieldErrors[`variants.${idx}.sku`]}</span>}
                    </label>

                    <label className="space-y-1">
                      <Label className="text-xs">Barcode</Label>
                      <Input
                        value={variant.barcode || ''}
                        onChange={(e) => updateVariant(idx, 'barcode', e.target.value)}
                        placeholder="Product barcode"
                        onClick={(e) => e.stopPropagation()}
                        disabled={props.saving}
                      />
                    </label>

                    <label className="space-y-1">
                      <Label className="text-xs">Purchase price</Label>
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={variant.costPrice}
                        onChange={(e) => updateVariant(idx, 'costPrice', e.target.value)}
                        onClick={(e) => e.stopPropagation()}
                        disabled={props.saving}
                        aria-invalid={Boolean(props.fieldErrors?.[`variants.${idx}.costPrice`])}
                      />
                      {props.fieldErrors?.[`variants.${idx}.costPrice`] && <span className="block text-xs text-destructive">{props.fieldErrors[`variants.${idx}.costPrice`]}</span>}
                    </label>

                    <label className="space-y-1">
                      <Label className="text-xs">MRP</Label>
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={variant.mrp}
                        onChange={(e) => updateVariant(idx, 'mrp', e.target.value)}
                        onClick={(e) => e.stopPropagation()}
                        disabled={props.saving}
                        aria-invalid={Boolean(props.fieldErrors?.[`variants.${idx}.mrp`])}
                      />
                    </label>

                    <label className="space-y-1">
                      <Label className="text-xs">Selling Price *</Label>
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={variant.sellingPrice}
                        onChange={(e) => updateVariant(idx, 'sellingPrice', e.target.value)}
                        onClick={(e) => e.stopPropagation()}
                        disabled={props.saving}
                        aria-invalid={Boolean(props.fieldErrors?.[`variants.${idx}.sellingPrice`])}
                      />
                      {props.fieldErrors?.[`variants.${idx}.sellingPrice`] && <span className="block text-xs text-destructive">{props.fieldErrors[`variants.${idx}.sellingPrice`]}</span>}
                    </label>

                    <label className="space-y-1">
                      <Label className="text-xs">{props.isEditing ? 'Current stock' : 'Opening stock'}</Label>
                      <Input
                        type="number"
                        min="0"
                        value={variant.stock || 0}
                        onChange={(e) => updateVariant(idx, 'stock', e.target.value)}
                        onClick={(e) => e.stopPropagation()}
                        disabled={props.saving || props.isEditing}
                        aria-invalid={Boolean(props.fieldErrors?.[`variants.${idx}.stock`])}
                      />
                      {props.isEditing && <span className="block text-xs text-muted-foreground">Stock adjustments are managed separately.</span>}
                      {props.fieldErrors?.[`variants.${idx}.stock`] && <span className="block text-xs text-destructive">{props.fieldErrors[`variants.${idx}.stock`]}</span>}
                    </label>

                    <label className="space-y-1">
                      <Label className="text-xs">Reorder Level</Label>
                      <Input
                        type="number"
                        min="0"
                        value={variant.reorderLevel || 0}
                        onChange={(e) => updateVariant(idx, 'reorderLevel', e.target.value)}
                        onClick={(e) => e.stopPropagation()}
                        disabled={props.saving}
                      />
                    </label>
                  </div>
                  {props.fieldErrors?.[`variants.${idx}.consumption`] && <p className="text-xs text-destructive">{props.fieldErrors[`variants.${idx}.consumption`]}</p>}
                  {props.fieldErrors?.[`variants.${idx}.customUnitName`] && <p className="text-xs text-destructive">{props.fieldErrors[`variants.${idx}.customUnitName`]}</p>}
                  <div className="flex items-center gap-2 rounded-md bg-muted/40 p-3 text-sm">
                    <Percent className="h-4 w-4 text-primary" />
                    <span>Estimated gross margin: <strong>{Number(variant.sellingPrice) > 0 ? `${(((Number(variant.sellingPrice) - Number(variant.costPrice)) / Number(variant.sellingPrice)) * 100).toFixed(1)}%` : '—'}</strong></span>
                  </div>
                  <div className="space-y-4 rounded-lg border bg-muted/20 p-4" onClick={(event) => event.stopPropagation()}>
                    <div>
                      <h3 className="font-medium">Unit &amp; measurement</h3>
                      <p className="text-xs text-muted-foreground">Choose how this product is purchased and how its stock is measured.</p>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      <label className="space-y-1 text-sm">
                        <Label>Unit category</Label>
                        <select
                          className="h-10 w-full rounded-md border bg-background px-3"
                          value={variant.unitCategory || ''}
                          onChange={(event) => updateVariantCategory(idx, event.target.value as ProductVariant['unitCategory'])}
                          disabled={props.saving}
                        >
                          <option value="">Not configured</option>
                          {unitCategories.map((category) => <option key={category.value} value={category.value}>{category.label}</option>)}
                        </select>
                      </label>
                      {variant.unitCategory && <>
                        <label className="space-y-1 text-sm">
                          <Label>Purchase unit</Label>
                          <select
                            className="h-10 w-full rounded-md border bg-background px-3"
                            value={variant.purchaseUnit || ''}
                            onChange={(event) => updateVariant(idx, 'purchaseUnit', event.target.value as InventoryUnit)}
                            disabled={props.saving}
                          >
                            <option value="">Select purchase unit</option>
                            {unitsForCategory(variant.unitCategory, true).map((unit) => <option key={unit} value={unit}>{labelForUnit(unit)}</option>)}
                          </select>
                        </label>
                        <label className="space-y-1 text-sm">
                          <Label>Stock measured in</Label>
                          <select
                            className="h-10 w-full rounded-md border bg-background px-3"
                            value={variant.stockUnit || ''}
                            onChange={(event) => updateVariant(idx, 'stockUnit', event.target.value as InventoryUnit)}
                            disabled={props.saving}
                          >
                            {unitsForCategory(variant.unitCategory).map((unit) => <option key={unit} value={unit}>{labelForUnit(unit)}</option>)}
                          </select>
                        </label>
                        {variant.purchaseUnit && variant.purchaseUnit !== variant.stockUnit && (
                          <label className="space-y-1 text-sm sm:col-span-2 lg:col-span-1">
                            <Label>Stock units in one {labelForUnit(variant.purchaseUnit)}</Label>
                            <Input
                              type="number"
                              min="0.000001"
                              step="0.001"
                              value={variant.packageSize ?? ''}
                              onChange={(event) => updateVariant(idx, 'packageSize', event.target.value === '' ? undefined : Number(event.target.value))}
                              disabled={props.saving}
                            />
                          </label>
                        )}
                      </>}
                    </div>
                    {variant.unitCategory && variant.purchaseUnit && variant.stockUnit && (
                      <div className="rounded-md bg-background p-3 text-sm">
                        <p className="font-medium">Purchase conversion</p>
                        {(() => {
                          const one = purchaseToStockQuantity(variant, 1)
                          const five = purchaseToStockQuantity(variant, 5)
                          return one === undefined || five === undefined ? (
                            <p className="mt-1 text-amber-700">Enter the package size to preview this conversion.</p>
                          ) : (
                            <p className="mt-1 text-muted-foreground">
                              1 {labelForUnit(variant.purchaseUnit)} = {one.toLocaleString()} {labelForUnit(variant.stockUnit)}
                              {' · '}5 {labelForUnit(variant.purchaseUnit)} = {five.toLocaleString()} {labelForUnit(variant.stockUnit)}
                            </p>
                          )
                        })()}
                      </div>
                    )}
                    <p className="text-xs text-muted-foreground">
                      Opening stock and minimum stock alert are entered in {labelForUnit(variant.stockUnit) || 'the stock unit'}.
                    </p>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Submit Buttons */}
      <div className="sticky bottom-0 z-10 -mx-4 flex flex-col-reverse gap-3 border-t bg-background/95 p-4 backdrop-blur sm:-mx-6 sm:flex-row sm:justify-end lg:-mx-8">
        <Button variant="outline" onClick={props.onBack} disabled={props.saving}>
          Cancel
        </Button>
        <Button onClick={props.onSubmit} disabled={props.saving || Boolean(props.productLoadError)} size="lg" className="w-full sm:w-auto">
          {props.saving ? (
            <>
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              Saving...
            </>
          ) : (
            <>
              <Edit className="h-4 w-4 mr-2" />
              {props.form.name ? 'Update Product' : 'Create Product'}
            </>
          )}
        </Button>
      </div>
    </div>
  )
}
