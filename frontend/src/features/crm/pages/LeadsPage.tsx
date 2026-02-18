import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { useForm } from 'react-hook-form';
import apiClient from '@/services/api';
import { DataTable } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Badge';
import { Lead, PaginatedResponse, LeadStatus } from '@/types';

interface CreateLeadForm {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  company?: string;
  source?: string;
  status: LeadStatus;
}

const statusColors: Record<LeadStatus, 'blue' | 'yellow' | 'green' | 'red' | 'purple'> = {
  NEW: 'blue',
  CONTACTED: 'yellow',
  QUALIFIED: 'green',
  LOST: 'red',
  CONVERTED: 'purple',
};

export function LeadsPage() {
  const [page, setPage] = useState(1);
  const [showModal, setShowModal] = useState(false);
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['leads', page],
    queryFn: async () => {
      const res = await apiClient.get<{ data: PaginatedResponse<Lead> }>(`/crm/leads?page=${page}&limit=20`);
      return res.data.data;
    },
  });

  const { register, handleSubmit, reset } = useForm<CreateLeadForm>({ defaultValues: { status: 'NEW' } });

  const createMutation = useMutation({
    mutationFn: (form: CreateLeadForm) => apiClient.post('/crm/leads', form),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['leads'] }); toast.success('Lead created'); setShowModal(false); reset(); },
    onError: () => toast.error('Failed to create lead'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiClient.delete(`/crm/leads/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['leads'] }); toast.success('Lead removed'); },
    onError: () => toast.error('Failed to remove lead'),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Leads</h1>
        <button onClick={() => setShowModal(true)} className="btn-primary flex items-center gap-2">
          <Plus size={16} /> Add Lead
        </button>
      </div>

      <DataTable
        columns={[
          { key: 'name', header: 'Name', render: (l) => `${l.firstName} ${l.lastName}` },
          { key: 'email', header: 'Email' },
          { key: 'company', header: 'Company', render: (l) => l.company ?? '-' },
          { key: 'source', header: 'Source', render: (l) => l.source ?? '-' },
          { key: 'status', header: 'Status', render: (l) => <Badge label={l.status} variant={statusColors[l.status]} /> },
          { key: 'createdAt', header: 'Created', render: (l) => new Date(l.createdAt).toLocaleDateString() },
        ]}
        data={data?.data ?? []}
        isLoading={isLoading}
        page={page}
        totalPages={data?.meta.totalPages ?? 1}
        total={data?.meta.total ?? 0}
        onPageChange={setPage}
        actions={(l) => (
          <button onClick={() => deleteMutation.mutate(l.id)} className="text-red-500 hover:text-red-700">
            <Trash2 size={16} />
          </button>
        )}
      />

      <Modal isOpen={showModal} onClose={() => { setShowModal(false); reset(); }} title="Add Lead" size="md">
        <form onSubmit={handleSubmit((d) => createMutation.mutate(d))} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">First Name</label>
              <input {...register('firstName', { required: true })} className="input-field" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Last Name</label>
              <input {...register('lastName', { required: true })} className="input-field" />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
            <input {...register('email', { required: true })} type="email" className="input-field" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Phone</label>
              <input {...register('phone')} className="input-field" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Company</label>
              <input {...register('company')} className="input-field" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Source</label>
              <input {...register('source')} className="input-field" placeholder="Website, Referral..." />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Status</label>
              <select {...register('status')} className="input-field">
                {(['NEW', 'CONTACTED', 'QUALIFIED', 'LOST', 'CONVERTED'] as LeadStatus[]).map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={createMutation.isPending} className="btn-primary">
              {createMutation.isPending ? 'Creating...' : 'Create Lead'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
