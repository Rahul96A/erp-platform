import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, UserX } from 'lucide-react';
import toast from 'react-hot-toast';
import { useForm } from 'react-hook-form';
import apiClient from '@/services/api';
import { DataTable } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Badge';
import { Employee, PaginatedResponse, EmployeeStatus, EmploymentType } from '@/types';

interface CreateEmployeeForm {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  jobTitle: string;
  department?: string;
  employmentType: EmploymentType;
  salary?: number;
  hireDate: string;
}

const statusColors: Record<EmployeeStatus, 'green' | 'gray' | 'red'> = {
  ACTIVE: 'green',
  INACTIVE: 'gray',
  TERMINATED: 'red',
};

export function EmployeesPage() {
  const [page, setPage] = useState(1);
  const [showModal, setShowModal] = useState(false);
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['employees', page],
    queryFn: async () => {
      const res = await apiClient.get<{ data: PaginatedResponse<Employee> }>(`/hr/employees?page=${page}&limit=20`);
      return res.data.data;
    },
  });

  const { register, handleSubmit, reset } = useForm<CreateEmployeeForm>({
    defaultValues: { employmentType: 'FULL_TIME' },
  });

  const createMutation = useMutation({
    mutationFn: (form: CreateEmployeeForm) => apiClient.post('/hr/employees', form),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['employees'] }); toast.success('Employee added'); setShowModal(false); reset(); },
    onError: () => toast.error('Failed to add employee'),
  });

  const terminateMutation = useMutation({
    mutationFn: (id: string) => apiClient.patch(`/hr/employees/${id}/terminate`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['employees'] }); toast.success('Employee terminated'); },
    onError: () => toast.error('Failed to terminate employee'),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Employees</h1>
        <button onClick={() => setShowModal(true)} className="btn-primary flex items-center gap-2">
          <Plus size={16} /> Add Employee
        </button>
      </div>

      <DataTable
        columns={[
          { key: 'name', header: 'Name', render: (e) => `${e.firstName} ${e.lastName}` },
          { key: 'email', header: 'Email' },
          { key: 'jobTitle', header: 'Job Title' },
          { key: 'department', header: 'Department', render: (e) => e.department ?? '-' },
          { key: 'employmentType', header: 'Type', render: (e) => <Badge label={e.employmentType.replace('_', ' ')} variant="blue" /> },
          { key: 'status', header: 'Status', render: (e) => <Badge label={e.status} variant={statusColors[e.status]} /> },
          { key: 'hireDate', header: 'Hired', render: (e) => new Date(e.hireDate).toLocaleDateString() },
        ]}
        data={data?.data ?? []}
        isLoading={isLoading}
        page={page}
        totalPages={data?.meta.totalPages ?? 1}
        total={data?.meta.total ?? 0}
        onPageChange={setPage}
        actions={(e) => (
          e.status === 'ACTIVE' ? (
            <button onClick={() => terminateMutation.mutate(e.id)} className="text-red-500 hover:text-red-700 flex items-center gap-1 text-xs">
              <UserX size={14} /> Terminate
            </button>
          ) : null
        )}
      />

      <Modal isOpen={showModal} onClose={() => { setShowModal(false); reset(); }} title="Add Employee" size="lg">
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
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
              <input {...register('email', { required: true })} type="email" className="input-field" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Phone</label>
              <input {...register('phone')} className="input-field" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Job Title</label>
              <input {...register('jobTitle', { required: true })} className="input-field" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Department</label>
              <input {...register('department')} className="input-field" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Employment Type</label>
              <select {...register('employmentType')} className="input-field">
                <option value="FULL_TIME">Full Time</option>
                <option value="PART_TIME">Part Time</option>
                <option value="CONTRACT">Contract</option>
                <option value="INTERN">Intern</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Salary</label>
              <input {...register('salary', { valueAsNumber: true })} type="number" className="input-field" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Hire Date</label>
              <input {...register('hireDate', { required: true })} type="date" className="input-field" />
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={createMutation.isPending} className="btn-primary">
              {createMutation.isPending ? 'Adding...' : 'Add Employee'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
