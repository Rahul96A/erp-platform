import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import apiClient from '@/services/api';
import { DataTable } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Badge';
import { User, PaginatedResponse } from '@/types';
import { useForm } from 'react-hook-form';

interface CreateUserForm {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  role: 'ADMIN' | 'MANAGER' | 'USER';
}

export function UsersPage() {
  const [page, setPage] = useState(1);
  const [showModal, setShowModal] = useState(false);
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['users', page],
    queryFn: async () => {
      const res = await apiClient.get<{ data: PaginatedResponse<User> }>(`/users?page=${page}&limit=20`);
      return res.data.data;
    },
  });

  const createMutation = useMutation({
    mutationFn: (form: CreateUserForm) => apiClient.post('/users', form),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['users'] });
      toast.success('User created');
      setShowModal(false);
    },
    onError: () => toast.error('Failed to create user'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiClient.delete(`/users/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['users'] });
      toast.success('User removed');
    },
    onError: () => toast.error('Failed to remove user'),
  });

  const { register, handleSubmit, reset } = useForm<CreateUserForm>();

  const roleColor = (role: string) =>
    ({ ADMIN: 'red', MANAGER: 'blue', USER: 'gray' })[role] as 'red' | 'blue' | 'gray';

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Users</h1>
        <button onClick={() => setShowModal(true)} className="btn-primary flex items-center gap-2">
          <Plus size={16} /> Add User
        </button>
      </div>

      <DataTable
        columns={[
          { key: 'name', header: 'Name', render: (u) => `${u.firstName} ${u.lastName}` },
          { key: 'email', header: 'Email' },
          { key: 'role', header: 'Role', render: (u) => <Badge label={u.role} variant={roleColor(u.role)} /> },
          { key: 'isActive', header: 'Active', render: (u) => <Badge label={u.isActive ? 'Active' : 'Inactive'} variant={u.isActive ? 'green' : 'gray'} /> },
          { key: 'createdAt', header: 'Created', render: (u) => new Date(u.createdAt).toLocaleDateString() },
        ]}
        data={data?.data ?? []}
        isLoading={isLoading}
        page={page}
        totalPages={data?.meta.totalPages ?? 1}
        total={data?.meta.total ?? 0}
        onPageChange={setPage}
        actions={(u) => (
          <button
            onClick={() => deleteMutation.mutate(u.id)}
            className="text-red-500 hover:text-red-700 transition-colors"
          >
            <Trash2 size={16} />
          </button>
        )}
      />

      <Modal isOpen={showModal} onClose={() => { setShowModal(false); reset(); }} title="Add User">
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
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Password</label>
            <input {...register('password', { required: true })} type="password" className="input-field" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Role</label>
            <select {...register('role')} className="input-field">
              <option value="USER">User</option>
              <option value="MANAGER">Manager</option>
              <option value="ADMIN">Admin</option>
            </select>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={createMutation.isPending} className="btn-primary">
              {createMutation.isPending ? 'Creating...' : 'Create User'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
