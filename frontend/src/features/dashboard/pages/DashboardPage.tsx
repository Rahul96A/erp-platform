import { useQuery } from '@tanstack/react-query';
import { TrendingUp, TrendingDown, FileText, Users, Package, Briefcase } from 'lucide-react';
import apiClient from '@/services/api';
import { DashboardMetrics } from '@/types';

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: React.ElementType;
  iconColor: string;
  trend?: number;
}

function StatCard({ title, value, subtitle, icon: Icon, iconColor, trend }: StatCardProps) {
  return (
    <div className="stat-card">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-gray-500">{title}</p>
          <p className="mt-1 text-2xl font-bold text-gray-900">{value}</p>
          {subtitle && <p className="text-xs text-gray-500 mt-1">{subtitle}</p>}
        </div>
        <div className={`w-12 h-12 rounded-full flex items-center justify-center ${iconColor}`}>
          <Icon size={22} />
        </div>
      </div>
      {trend !== undefined && (
        <div className={`mt-3 flex items-center gap-1 text-sm ${trend >= 0 ? 'text-green-600' : 'text-red-600'}`}>
          {trend >= 0 ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
          <span>{Math.abs(trend).toFixed(1)}% vs last month</span>
        </div>
      )}
    </div>
  );
}

export function DashboardPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['dashboard-metrics'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: DashboardMetrics }>('/dashboard/metrics');
      return res.data.data;
    },
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="stat-card animate-pulse">
              <div className="h-20 bg-gray-100 rounded" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!data) return null;

  const fmt = (n: number) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
        <StatCard
          title="Total Revenue"
          value={fmt(data.revenue.total)}
          subtitle={`This month: ${fmt(data.revenue.thisMonth)}`}
          icon={TrendingUp}
          iconColor="bg-green-100 text-green-600"
          trend={data.revenue.growth}
        />
        <StatCard
          title="Invoices"
          value={data.invoices.total}
          subtitle={`${data.invoices.overdue} overdue`}
          icon={FileText}
          iconColor="bg-blue-100 text-blue-600"
        />
        <StatCard
          title="Customers"
          value={data.customers.total}
          subtitle={`+${data.customers.newThisMonth} this month`}
          icon={Users}
          iconColor="bg-purple-100 text-purple-600"
        />
        <StatCard
          title="Leads"
          value={data.leads.total}
          subtitle={`${data.leads.byStatus['QUALIFIED'] ?? 0} qualified`}
          icon={TrendingUp}
          iconColor="bg-yellow-100 text-yellow-600"
        />
        <StatCard
          title="Products"
          value={data.inventory.totalProducts}
          subtitle={`${data.inventory.lowStockCount} low stock`}
          icon={Package}
          iconColor="bg-orange-100 text-orange-600"
        />
        <StatCard
          title="Employees"
          value={data.employees.total}
          subtitle={`${data.employees.active} active`}
          icon={Briefcase}
          iconColor="bg-teal-100 text-teal-600"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card">
          <h2 className="text-base font-semibold text-gray-900 mb-4">Invoice Breakdown</h2>
          <div className="space-y-3">
            {[
              { label: 'Paid', value: data.invoices.paid, color: 'bg-green-500' },
              { label: 'Draft', value: data.invoices.draft, color: 'bg-gray-400' },
              { label: 'Overdue', value: data.invoices.overdue, color: 'bg-red-500' },
            ].map((item) => (
              <div key={item.label} className="flex items-center gap-3">
                <div className={`w-3 h-3 rounded-full ${item.color}`} />
                <span className="text-sm text-gray-600 flex-1">{item.label}</span>
                <span className="text-sm font-semibold text-gray-900">{item.value}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <h2 className="text-base font-semibold text-gray-900 mb-4">Lead Pipeline</h2>
          <div className="space-y-3">
            {Object.entries(data.leads.byStatus).map(([status, count]) => (
              <div key={status} className="flex items-center gap-3">
                <div className="w-3 h-3 rounded-full bg-primary-500" />
                <span className="text-sm text-gray-600 flex-1">{status}</span>
                <span className="text-sm font-semibold text-gray-900">{count}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
