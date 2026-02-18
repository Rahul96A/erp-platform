import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import apiClient from '@/services/api';
import { useAuthStore } from '@/store/auth.store';
import { User } from '@/types';

interface RegisterFormData {
  tenantName: string;
  tenantSlug: string;
  firstName: string;
  lastName: string;
  email: string;
  password: string;
}

export function RegisterPage() {
  const navigate = useNavigate();
  const { setAuth } = useAuthStore();

  const { register, handleSubmit, formState: { errors } } = useForm<RegisterFormData>();

  const mutation = useMutation({
    mutationFn: async (data: RegisterFormData) => {
      const res = await apiClient.post<{ data: { accessToken: string; refreshToken: string; user: User } }>(
        '/auth/register',
        data,
      );
      return { ...res.data.data, tenantSlug: data.tenantSlug };
    },
    onSuccess: (data) => {
      setAuth(data.accessToken, data.refreshToken, data.user, data.tenantSlug);
      toast.success('Account created successfully!');
      navigate('/dashboard');
    },
    onError: () => {
      toast.error('Registration failed. Slug may already be taken.');
    },
  });

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4">
      <div className="max-w-md w-full space-y-8">
        <div className="text-center">
          <h1 className="text-3xl font-bold text-primary-900">ERP Platform</h1>
          <h2 className="mt-2 text-xl font-semibold text-gray-900">Create your company account</h2>
          <p className="mt-1 text-sm text-gray-600">
            Already have an account?{' '}
            <Link to="/login" className="text-primary-600 hover:underline">
              Sign in
            </Link>
          </p>
        </div>

        <form className="card space-y-5" onSubmit={handleSubmit((d) => mutation.mutate(d))}>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">First Name</label>
              <input {...register('firstName', { required: 'Required' })} className="input-field" />
              {errors.firstName && <p className="text-xs text-red-600 mt-1">{errors.firstName.message}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Last Name</label>
              <input {...register('lastName', { required: 'Required' })} className="input-field" />
              {errors.lastName && <p className="text-xs text-red-600 mt-1">{errors.lastName.message}</p>}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Company Name</label>
            <input {...register('tenantName', { required: 'Required' })} className="input-field" placeholder="Acme Corp" />
            {errors.tenantName && <p className="text-xs text-red-600 mt-1">{errors.tenantName.message}</p>}
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Company Slug</label>
            <input
              {...register('tenantSlug', {
                required: 'Required',
                pattern: { value: /^[a-z0-9-]+$/, message: 'Lowercase letters, numbers, hyphens only' },
              })}
              className="input-field"
              placeholder="acme-corp"
            />
            {errors.tenantSlug && <p className="text-xs text-red-600 mt-1">{errors.tenantSlug.message}</p>}
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
            <input {...register('email', { required: 'Required' })} type="email" className="input-field" />
            {errors.email && <p className="text-xs text-red-600 mt-1">{errors.email.message}</p>}
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Password</label>
            <input {...register('password', { required: 'Required', minLength: { value: 8, message: 'Min 8 chars' } })} type="password" className="input-field" />
            {errors.password && <p className="text-xs text-red-600 mt-1">{errors.password.message}</p>}
          </div>

          <button type="submit" disabled={mutation.isPending} className="btn-primary w-full">
            {mutation.isPending ? 'Creating account...' : 'Create account'}
          </button>
        </form>
      </div>
    </div>
  );
}
