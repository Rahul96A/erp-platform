import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';
import { useForm } from 'react-hook-form';
import apiClient from '@/services/api';
import { DataTable } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Badge';
import { Product, PaginatedResponse } from '@/types';

interface CreateProductForm {
  sku: string;
  name: string;
  description?: string;
  unitPrice: number;
  stockQuantity?: number;
  lowStockAlert?: number;
  unit?: string;
}

export function ProductsPage() {
  const [page, setPage] = useState(1);
  const [showModal, setShowModal] = useState(false);
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['products', page],
    queryFn: async () => {
      const res = await apiClient.get<{ data: PaginatedResponse<Product> }>(`/inventory/products?page=${page}&limit=20`);
      return res.data.data;
    },
  });

  const { register, handleSubmit, reset } = useForm<CreateProductForm>();

  const createMutation = useMutation({
    mutationFn: (form: CreateProductForm) => apiClient.post('/inventory/products', form),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['products'] }); toast.success('Product created'); setShowModal(false); reset(); },
    onError: () => toast.error('Failed to create product'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiClient.delete(`/inventory/products/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['products'] }); toast.success('Product removed'); },
    onError: () => toast.error('Failed to remove product'),
  });

  const isLowStock = (p: Product) => parseFloat(p.stockQuantity) <= parseFloat(p.lowStockAlert);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Products</h1>
        <button onClick={() => setShowModal(true)} className="btn-primary flex items-center gap-2">
          <Plus size={16} /> Add Product
        </button>
      </div>

      <DataTable
        columns={[
          { key: 'sku', header: 'SKU' },
          { key: 'name', header: 'Name' },
          { key: 'unitPrice', header: 'Price', render: (p) => `$${parseFloat(p.unitPrice).toFixed(2)}` },
          {
            key: 'stockQuantity',
            header: 'Stock',
            render: (p) => (
              <span className={`flex items-center gap-1 ${isLowStock(p) ? 'text-red-600 font-semibold' : ''}`}>
                {isLowStock(p) && <AlertTriangle size={14} />}
                {parseFloat(p.stockQuantity).toFixed(0)} {p.unit}
              </span>
            ),
          },
          { key: 'isActive', header: 'Status', render: (p) => <Badge label={p.isActive ? 'Active' : 'Inactive'} variant={p.isActive ? 'green' : 'gray'} /> },
        ]}
        data={data?.data ?? []}
        isLoading={isLoading}
        page={page}
        totalPages={data?.meta.totalPages ?? 1}
        total={data?.meta.total ?? 0}
        onPageChange={setPage}
        actions={(p) => (
          <button onClick={() => deleteMutation.mutate(p.id)} className="text-red-500 hover:text-red-700">
            <Trash2 size={16} />
          </button>
        )}
      />

      <Modal isOpen={showModal} onClose={() => { setShowModal(false); reset(); }} title="Add Product">
        <form onSubmit={handleSubmit((d) => createMutation.mutate(d))} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">SKU</label>
              <input {...register('sku', { required: true })} className="input-field" placeholder="PROD-001" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Unit</label>
              <input {...register('unit')} className="input-field" placeholder="pcs" />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Name</label>
            <input {...register('name', { required: true })} className="input-field" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
            <textarea {...register('description')} className="input-field" rows={2} />
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Unit Price</label>
              <input {...register('unitPrice', { required: true, valueAsNumber: true })} type="number" step="0.01" className="input-field" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Stock Qty</label>
              <input {...register('stockQuantity', { valueAsNumber: true })} type="number" className="input-field" defaultValue={0} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Low Stock Alert</label>
              <input {...register('lowStockAlert', { valueAsNumber: true })} type="number" className="input-field" defaultValue={10} />
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={createMutation.isPending} className="btn-primary">
              {createMutation.isPending ? 'Creating...' : 'Create Product'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
