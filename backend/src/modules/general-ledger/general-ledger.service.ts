import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { PaginationDto, paginate, PaginatedResult } from '../../common/dto/pagination.dto';

export interface TrialBalance {
  accountCode: string;
  accountName: string;
  totalDebits: bigint;
  totalCredits: bigint;
  balance: bigint; // positive = net debit balance, negative = net credit balance
}

export interface BalanceCheckResult {
  balanced: boolean;
  totalDebits: bigint;
  totalCredits: bigint;
  discrepancyCents: bigint;
}

@Injectable()
export class GeneralLedgerService {
  private readonly logger = new Logger(GeneralLedgerService.name);

  constructor(private readonly prisma: PrismaService) {}

  async findEntries(
    tenantId: string,
    query: PaginationDto & { accountCode?: string; invoiceId?: string; purchaseOrderId?: string },
  ): Promise<PaginatedResult<unknown>> {
    const { page = 1, limit = 100, accountCode, invoiceId, purchaseOrderId } = query;
    const skip = (page - 1) * limit;

    const where = {
      tenantId,
      ...(accountCode && { accountCode }),
      ...(invoiceId && { invoiceId }),
      ...(purchaseOrderId && { purchaseOrderId }),
    };

    const [entries, total] = await this.prisma.$transaction([
      this.prisma.generalLedgerEntry.findMany({
        where,
        skip,
        take: limit,
        orderBy: { entryDate: 'desc' },
      }),
      this.prisma.generalLedgerEntry.count({ where }),
    ]);

    return paginate(entries, total, page, limit);
  }

  /**
   * Trial Balance: aggregated debit and credit totals per account code.
   * Returns rows sorted by accountCode.
   *
   * Also runs a consistency check: the sum of all debits across ALL accounts
   * MUST equal the sum of all credits (double-entry accounting invariant).
   * Any discrepancy is logged as an error so on-call can investigate.
   */
  async getTrialBalance(tenantId: string): Promise<TrialBalance[]> {
    const rows = await this.prisma.generalLedgerEntry.groupBy({
      by: ['accountCode', 'accountName', 'type'],
      where: { tenantId },
      _sum: { amountCents: true },
      orderBy: { accountCode: 'asc' },
    });

    // Merge DEBIT and CREDIT rows per account
    const map = new Map<string, TrialBalance>();
    for (const row of rows) {
      const key = row.accountCode;
      if (!map.has(key)) {
        map.set(key, {
          accountCode: row.accountCode,
          accountName: row.accountName,
          totalDebits: 0n,
          totalCredits: 0n,
          balance: 0n,
        });
      }
      const entry = map.get(key)!;
      const amount = BigInt(row._sum.amountCents ?? 0);
      if (row.type === 'DEBIT') entry.totalDebits += amount;
      else entry.totalCredits += amount;
    }

    for (const entry of map.values()) {
      entry.balance = entry.totalDebits - entry.totalCredits;
    }

    const result = Array.from(map.values()).sort((a, b) =>
      a.accountCode.localeCompare(b.accountCode),
    );

    // ── Double-entry consistency check ────────────────────────────────────────
    // In a correct double-entry ledger, total debits === total credits across
    // ALL accounts.  Any discrepancy is a data integrity bug that must be
    // investigated immediately — log it as an error so alerting fires.
    const check = this.assertBalanced(tenantId, result);
    if (!check.balanced) {
      this.logger.error(
        `GL IMBALANCE detected for tenant=${tenantId}: ` +
          `debits=${check.totalDebits} credits=${check.totalCredits} ` +
          `discrepancy=${check.discrepancyCents} cents. ` +
          `This indicates a bug in GL posting logic — investigate immediately.`,
      );
    }
    // ─────────────────────────────────────────────────────────────────────────

    return result;
  }

  /**
   * Run the balance check independently (e.g. from a scheduled health job).
   * Returns the result without throwing — the caller decides what to do.
   */
  async checkBalance(tenantId: string): Promise<BalanceCheckResult> {
    const trialBalance = await this.getTrialBalance(tenantId);
    return this.assertBalanced(tenantId, trialBalance);
  }

  private assertBalanced(tenantId: string, rows: TrialBalance[]): BalanceCheckResult {
    let totalDebits = 0n;
    let totalCredits = 0n;

    for (const row of rows) {
      totalDebits += row.totalDebits;
      totalCredits += row.totalCredits;
    }

    const discrepancyCents = totalDebits - totalCredits;
    const balanced = discrepancyCents === 0n;

    if (!balanced) {
      // Structured log so log aggregators can create alerts on this pattern
      this.logger.error({
        message: 'GL_IMBALANCE',
        tenantId,
        totalDebitsCents: totalDebits.toString(),
        totalCreditsCents: totalCredits.toString(),
        discrepancyCents: discrepancyCents.toString(),
      });
    }

    return { balanced, totalDebits, totalCredits, discrepancyCents };
  }
}
