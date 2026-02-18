import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import apiClient from '@/services/api';
import { useAuthStore } from '@/store/auth.store';
import { User } from '@/types';

interface LoginFormData {
  tenantSlug: string;
  email: string;
  password: string;
}

interface LoginResponse {
  data: {
    accessToken: string;
    refreshToken: string;
    user: User;
  };
}

export function LoginPage() {
  const navigate = useNavigate();
  const { setAuth } = useAuthStore();

  const { register, handleSubmit, formState: { errors } } = useForm<LoginFormData>();

  const mutation = useMutation({
    mutationFn: async (data: LoginFormData) => {
      const res = await apiClient.post<LoginResponse>('/auth/login', data);
      return res.data.data;
    },
    onSuccess: (data, variables) => {
      setAuth(data.accessToken, data.refreshToken, data.user, variables.tenantSlug);
      toast.success('Welcome back!');
      navigate('/dashboard');
    },
    onError: () => {
      toast.error('Invalid credentials. Please try again.');
    },
  });

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4">
      <div className="max-w-md w-full space-y-8">
        <div className="text-center">
          <h1 className="text-3xl font-bold text-primary-900">ERP Platform</h1>
          <h2 className="mt-2 text-xl font-semibold text-gray-900">Sign in to your account</h2>
          <p className="mt-1 text-sm text-gray-600">
            Don't have an account?{' '}
            <Link to="/register" className="text-primary-600 hover:underline">
              Register
            </Link>
          </p>
        </div>

        <form className="card space-y-5" onSubmit={handleSubmit((d) => mutation.mutate(d))}>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Company Slug</label>
            <input
              {...register('tenantSlug', { required: 'Required' })}
              className="input-field"
              placeholder="my-company"
            />
            {errors.tenantSlug && <p className="text-xs text-red-600 mt-1">{errors.tenantSlug.message}</p>}
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
            <input
              {...register('email', { required: 'Required' })}
              type="email"
              className="input-field"
              placeholder="admin@company.com"
            />
            {errors.email && <p className="text-xs text-red-600 mt-1">{errors.email.message}</p>}
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Password</label>
            <input
              {...register('password', { required: 'Required' })}
              type="password"
              className="input-field"
            />
            {errors.password && <p className="text-xs text-red-600 mt-1">{errors.password.message}</p>}
          </div>

          <button
            type="submit"
            disabled={mutation.isPending}
            className="btn-primary w-full"
          >
            {mutation.isPending ? 'Signing in...' : 'Sign in'}
          </button>
        </form>
      </div>
    </div>
  );
}
