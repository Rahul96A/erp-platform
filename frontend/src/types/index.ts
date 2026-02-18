export type UserRole = 'ADMIN' | 'MANAGER' | 'USER';
export type SubscriptionPlan = 'BASIC' | 'PRO' | 'ENTERPRISE';
export type SubscriptionStatus = 'ACTIVE' | 'PAST_DUE' | 'CANCELED' | 'TRIALING';
export type LeadStatus = 'NEW' | 'CONTACTED' | 'QUALIFIED' | 'LOST' | 'CONVERTED';
export type InvoiceStatus = 'DRAFT' | 'SENT' | 'PAID' | 'OVERDUE' | 'CANCELED';
export type StockMovementType = 'IN' | 'OUT' | 'ADJUSTMENT';
export type EmploymentType = 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'INTERN';
export type EmployeeStatus = 'ACTIVE' | 'INACTIVE' | 'TERMINATED';

export interface User {
  id: string;
  tenantId: string;
  email: string;
  firstName: string;
  lastName: string;
  role: UserRole;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  user: User | null;
}

export interface Lead {
  id: string;
  tenantId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  company: string | null;
  status: LeadStatus;
  notes: string | null;
  assignedTo: string | null;
  source: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  tenantId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  company: string | null;
  address: string | null;
  city: string | null;
  country: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceLineItem {
  id: string;
  description: string;
  quantity: string;
  unitPrice: string;
  amount: string;
}

export interface Invoice {
  id: string;
  tenantId: string;
  customerId: string;
  customer: { firstName: string; lastName: string; email: string };
  number: string;
  status: InvoiceStatus;
  issueDate: string;
  dueDate: string;
  subtotal: string;
  taxRate: string;
  taxAmount: string;
  total: string;
  notes: string | null;
  paidAt: string | null;
  lineItems: InvoiceLineItem[];
  createdAt: string;
}

export interface Product {
  id: string;
  tenantId: string;
  sku: string;
  name: string;
  description: string | null;
  unitPrice: string;
  stockQuantity: string;
  lowStockAlert: string;
  unit: string;
  isActive: boolean;
  createdAt: string;
}

export interface Employee {
  id: string;
  tenantId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  jobTitle: string;
  department: string | null;
  employmentType: EmploymentType;
  status: EmployeeStatus;
  salary: string | null;
  hireDate: string;
  terminatedAt: string | null;
  managerId: string | null;
  manager?: { id: string; firstName: string; lastName: string } | null;
  createdAt: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface ApiResponse<T> {
  data: T;
}

export interface DashboardMetrics {
  revenue: { total: number; thisMonth: number; lastMonth: number; growth: number };
  invoices: { total: number; paid: number; overdue: number; draft: number };
  customers: { total: number; newThisMonth: number };
  leads: { total: number; byStatus: Record<string, number> };
  inventory: { totalProducts: number; lowStockCount: number };
  employees: { total: number; active: number };
}
