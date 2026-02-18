import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Send } from 'lucide-react';
import toast from 'react-hot-toast';
import apiClient from '@/services/api';
import { DataTable } from '@/components/ui/DataTable';
import { Badge } from '@/components/ui/Badge';
import { Invoice, PaginatedResponse, InvoiceStatus } from '@/types';

const statusColors: Record<InvoiceStatus, 'gray' | 'blue' | 'green' | 'red' | 'yellow'> = {
  DRAFT: 'gray',
  SENT: 'blue',
  PAID: 'green',
  OVERDUE: 'red',
  CANCELED: 'yellow',
};

export function InvoicesPage() {
  const [page, setPage] = useState(1);
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['invoices', page],
    queryFn: async () => {
      const res = await apiClient.get<{ data: PaginatedResponse<Invoice> }>(`/invoices?page=${page}&limit=20`);
      return res.data.data;
    },
  });

  const sendMutation = useMutation({
    mutationFn: (id: string) => apiClient.patch(`/invoices/${id}/status`, { status: 'SENT' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['invoices'] }); toast.success('Invoice sent'); },
    onError: () => toast.error('Failed to send invoice'),
  });

  const markPaidMutation = useMutation({
    mutationFn: (id: string) => apiClient.patch(`/invoices/${id}/status`, { status: 'PAID' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['invoices'] }); toast.success('Invoice marked as paid'); },
    onError: () => toast.error('Failed to update invoice'),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Invoices</h1>
      </div>

      <DataTable
        columns={[
          { key: 'number', header: 'Invoice #' },
          { key: 'customer', header: 'Customer', render: (i) => `${i.customer.firstName} ${i.customer.lastName}` },
          { key: 'total', header: 'Total', render: (i) => `$${parseFloat(i.total).toFixed(2)}` },
          { key: 'status', header: 'Status', render: (i) => <Badge label={i.status} variant={statusColors[i.status]} /> },
          { key: 'dueDate', header: 'Due Date', render: (i) => new Date(i.dueDate).toLocaleDateString() },
          { key: 'createdAt', header: 'Created', render: (i) => new Date(i.createdAt).toLocaleDateString() },
        ]}
        data={data?.data ?? []}
        isLoading={isLoading}
        page={page}
        totalPages={data?.meta.totalPages ?? 1}
        total={data?.meta.total ?? 0}
        onPageChange={setPage}
        actions={(invoice) => (
          <div className="flex items-center gap-2 justify-end">
            {invoice.status === 'DRAFT' && (
              <button
                onClick={() => sendMutation.mutate(invoice.id)}
                title="Send"
                className="text-blue-500 hover:text-blue-700 transition-colors"
              >
                <Send size={15} />
              </button>
            )}
            {invoice.status === 'SENT' && (
              <button
                onClick={() => markPaidMutation.mutate(invoice.id)}
                title="Mark as paid"
                className="text-green-500 hover:text-green-700 transition-colors text-xs font-medium"
              >
                Paid
              </button>
            )}
          </div>
        )}
      />
    </div>
  );
}
