import { Edit3, Package, Plus, Search, Trash2, Upload, X } from 'lucide-react';
import { useState } from 'react';
import type { Product, WorkspaceMode } from '../../shared/types.ts';
import { api, formatLkr, resizeImageFile } from '../api.ts';

interface CataloguePageProps {
  workspace: WorkspaceMode;
  products: Product[];
  onRefresh: () => Promise<void>;
}

interface ProductFormState {
  id?: string;
  sku: string;
  name: string;
  category: string;
  sizesText: string;
  coloursText: string;
  priceLkr: string;
  stock: string;
  aliasesText: string;
  description: string;
  imageUrl: string | null;
}

const EMPTY_FORM: ProductFormState = {
  sku: '',
  name: '',
  category: 'Womenswear',
  sizesText: 'S, M, L, XL',
  coloursText: 'Black, Ivory',
  priceLkr: '',
  stock: '10',
  aliasesText: '',
  description: '',
  imageUrl: null,
};

export function CataloguePage({ workspace, products, onRefresh }: CataloguePageProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState<ProductFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const categories = ['All', ...Array.from(new Set(products.map((p) => p.category)))];

  const filtered = products.filter((p) => {
    const matchCat = categoryFilter === 'All' || p.category === categoryFilter;
    const q = search.trim().toLowerCase();
    const matchSearch =
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      p.aliases.some((a) => a.toLowerCase().includes(q));
    return matchCat && matchSearch;
  });

  const openCreateModal = () => {
    setForm(EMPTY_FORM);
    setErrorMsg(null);
    setShowModal(true);
  };

  const openEditModal = (product: Product) => {
    setForm({
      id: product.id,
      sku: product.sku,
      name: product.name,
      category: product.category,
      sizesText: product.sizes.join(', '),
      coloursText: product.colours.join(', '),
      priceLkr: String(product.priceLkr),
      stock: String(product.stock),
      aliasesText: product.aliases.join(', '),
      description: product.description,
      imageUrl: product.imageUrl ?? null,
    });
    setErrorMsg(null);
    setShowModal(true);
  };

  const handleImageUpload = async (file: File | null) => {
    if (!file) return;
    try {
      const resized = await resizeImageFile(file, 900);
      setForm((prev) => ({ ...prev, imageUrl: resized.dataUrl }));
    } catch {
      setErrorMsg('Could not load that photo.');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const price = Number(form.priceLkr);
    const stock = Number(form.stock);
    if (!form.name.trim() || !form.sku.trim() || Number.isNaN(price) || price < 0) {
      setErrorMsg('Enter a product name, code, and price.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        workspace,
        sku: form.sku.trim(),
        name: form.name.trim(),
        category: form.category.trim() || 'General',
        sizes: form.sizesText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        colours: form.coloursText
          .split(',')
          .map((c) => c.trim())
          .filter(Boolean),
        priceLkr: price,
        stock: Number.isNaN(stock) ? 0 : Math.max(0, Math.round(stock)),
        aliases: form.aliasesText
          .split(',')
          .map((a) => a.trim())
          .filter(Boolean),
        description: form.description.trim(),
        imageUrl: form.imageUrl,
      };

      if (form.id) {
        await api.updateProduct(form.id, payload);
      } else {
        await api.createProduct(payload);
      }
      await onRefresh();
      setShowModal(false);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not save product.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    await api.deleteProduct(id);
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#B68D58] mb-1">
            {workspace === 'sample' ? 'Demo Store' : 'My Store'}
          </p>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold text-[#1E2421]">
            Products
          </h1>
          <p className="text-sm text-[#1E2421]/65 mt-1">
            Your store items, prices, and available stock.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#1B6B63] hover:bg-[#14534D] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add Product
        </button>
      </div>

      {/* Search & Categories */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#1E2421]/40 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products..."
            className="w-full pl-10 pr-3 py-2 text-sm bg-white border border-[#E7E2D8] rounded-xl text-[#1E2421]"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-white border border-[#E7E2D8] rounded-xl overflow-x-auto">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
                categoryFilter === cat
                  ? 'bg-[#1B6B63] text-white'
                  : 'text-[#1E2421]/65 hover:text-[#1E2421]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-[#E7E2D8] rounded-2xl p-12 text-center space-y-3">
          <Package className="w-8 h-8 text-[#1E2421]/25 mx-auto" />
          <p className="text-sm font-semibold text-[#1E2421]">No products yet</p>
          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#1B6B63] hover:bg-[#14534D] rounded-lg cursor-pointer"
          >
            Add First Product
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((product) => (
            <div
              key={product.id}
              className="bg-white border border-[#E7E2D8] rounded-2xl overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5"
            >
              <div className="aspect-[4/3] bg-[#F2EFE9] border-b border-[#E7E2D8] overflow-hidden">
                {product.imageUrl && !failedImages[product.id] ? (
                  <img
                    src={product.imageUrl}
                    alt={product.name}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedImages((prev) => ({ ...prev, [product.id]: true }))
                    }
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-6 text-[#1E2421]/45">
                    <Package className="w-7 h-7 mb-2 text-[#1B6B63]" />
                    <span className="font-mono text-xs">{product.sku}</span>
                  </div>
                )}
              </div>

              <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                <div>
                  <p className="text-xs text-[#1E2421]/55">
                    {product.category} · <span className="font-mono">{product.sku}</span>
                  </p>
                  <h2 className="font-semibold text-[#1E2421] text-base mt-1 leading-snug">
                    {product.name}
                  </h2>
                  <p className="text-xs text-[#1E2421]/60 mt-1.5">
                    {product.sizes.join(', ')}
                    {product.colours.length > 0 ? ` · ${product.colours.join(', ')}` : ''}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-[#E7E2D8]">
                  <div>
                    <p className="font-mono text-base font-semibold text-[#1E2421] tabular-nums">
                      {formatLkr(product.priceLkr)}
                    </p>
                    <p
                      className={`text-xs font-medium tabular-nums ${
                        product.stock <= 4 ? 'text-[#B45309]' : 'text-[#1B6B63]'
                      }`}
                    >
                      {product.stock} in stock
                    </p>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditModal(product)}
                      aria-label={`Edit ${product.name}`}
                      className="p-2 text-[#1E2421]/65 hover:text-[#1B6B63] hover:bg-[#FAF8F4] rounded-lg cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(product.id)}
                      aria-label={`Remove ${product.name}`}
                      className="p-2 text-[#1E2421]/45 hover:text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Product Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-[#1E2421]/55 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-[#E7E2D8] w-full max-w-lg p-6 space-y-4 my-8">
            <div className="flex items-center justify-between">
              <h2 className="font-editorial text-2xl font-semibold text-[#1E2421]">
                {form.id ? 'Edit Product' : 'Add Product'}
              </h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 text-[#1E2421]/55 hover:text-[#1E2421] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {errorMsg && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
                {errorMsg}
              </p>
            )}

            <form onSubmit={handleSave} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#1E2421] mb-1">Name *</label>
                  <input
                    required
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full rounded-lg border border-[#E7E2D8] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#1E2421] mb-1">Code / SKU *</label>
                  <input
                    required
                    type="text"
                    value={form.sku}
                    onChange={(e) => setForm({ ...form, sku: e.target.value })}
                    placeholder="KR-001"
                    className="w-full rounded-lg border border-[#E7E2D8] px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-[#1E2421] mb-1">Category</label>
                  <input
                    type="text"
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full rounded-lg border border-[#E7E2D8] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#1E2421] mb-1">Price (LKR) *</label>
                  <input
                    required
                    type="number"
                    min={0}
                    value={form.priceLkr}
                    onChange={(e) => setForm({ ...form, priceLkr: e.target.value })}
                    className="w-full rounded-lg border border-[#E7E2D8] px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#1E2421] mb-1">Stock</label>
                  <input
                    required
                    type="number"
                    min={0}
                    value={form.stock}
                    onChange={(e) => setForm({ ...form, stock: e.target.value })}
                    className="w-full rounded-lg border border-[#E7E2D8] px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#1E2421] mb-1">Sizes</label>
                  <input
                    type="text"
                    value={form.sizesText}
                    onChange={(e) => setForm({ ...form, sizesText: e.target.value })}
                    className="w-full rounded-lg border border-[#E7E2D8] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#1E2421] mb-1">Colours</label>
                  <input
                    type="text"
                    value={form.coloursText}
                    onChange={(e) => setForm({ ...form, coloursText: e.target.value })}
                    className="w-full rounded-lg border border-[#E7E2D8] px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-[#1E2421] mb-1">
                  Common Customer Names (optional)
                </label>
                <input
                  type="text"
                  value={form.aliasesText}
                  onChange={(e) => setForm({ ...form, aliasesText: e.target.value })}
                  placeholder="black top, kalu top"
                  className="w-full rounded-lg border border-[#E7E2D8] px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block font-medium text-[#1E2421] mb-1">Photo</label>
                <div className="flex items-center gap-3">
                  {form.imageUrl && (
                    <img
                      src={form.imageUrl}
                      alt="Preview"
                      className="w-16 h-12 object-cover rounded-lg border border-[#E7E2D8]"
                    />
                  )}
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#1E2421] bg-[#FAF8F4] hover:bg-[#F2EFE9] border border-[#E7E2D8] rounded-lg cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-[#1B6B63]" />
                    Upload Photo
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => handleImageUpload(e.target.files?.[0] || null)}
                    />
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#E7E2D8]">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-xs font-medium text-[#1E2421]/65 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-xs font-semibold text-white bg-[#1B6B63] hover:bg-[#14534D] rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
