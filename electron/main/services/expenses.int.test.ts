import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, AT, type Fixture } from './test-fixture';
import {
  cancelExpense,
  createExpense,
  createExpenseCategory,
  expenseSummary,
  getExpenseDetail,
  listExpenseCategories,
  listExpenses,
  setExpenseCategoryActive,
  updateExpense,
  updateExpenseCategory,
} from './expenses';

let f: Fixture;

beforeEach(() => {
  f = createFixture();
});

afterEach(() => {
  f.close();
});

function add(amountCents = 15000, date = '2026-01-20', categoryId = 1) {
  return createExpense(f.db, f.admin, { categoryId, amountCents, note: 'فاتورة', date }, AT);
}

describe('expenses', () => {
  it('creates an expense and returns it in the list', () => {
    const expense = add();
    expect(expense).toMatchObject({ amountCents: 15000, status: 'active', categoryName: 'إيجار' });
    const list = listExpenses(f.db, { page: 1, pageSize: 50 });
    expect(list.total).toBe(1);
    expect(list.items[0]!.id).toBe(expense.id);
  });

  it('validates the amount, date and category', () => {
    expect(() => add(0)).toThrow('INVALID_AMOUNT');
    expect(() => add(-5)).toThrow('INVALID_AMOUNT');
    expect(() => add(1000, '20-01-2026')).toThrow('INVALID_DATE');
    expect(() => add(1000, '2026-01-20', 999)).toThrow('NOT_FOUND:category');
    setExpenseCategoryActive(f.db, f.admin, 1, false, AT);
    expect(() => add()).toThrow('CATEGORY_INACTIVE');
  });

  it('edits with a before/after log and keeps money as integer piasters', () => {
    const expense = add();
    updateExpense(f.db, f.admin, expense.id, { amountCents: 20000, note: 'معدل' }, AT);
    const detail = getExpenseDetail(f.db, expense.id);
    expect(detail.amountCents).toBe(20000);
    expect(detail.note).toBe('معدل');
    const log = f.db.prepare("SELECT details_json FROM logs WHERE action='expenses.update'").get() as { details_json: string };
    const parsed = JSON.parse(log.details_json);
    expect(parsed.before.amount_cents).toBe(15000);
    expect(parsed.after.amountCents).toBe(20000);
  });

  it('cancels instead of deleting and requires a reason', () => {
    const expense = add();
    expect(() => cancelExpense(f.db, f.admin, expense.id, '   ', AT)).toThrow('REASON_REQUIRED');
    cancelExpense(f.db, f.admin, expense.id, 'مسجل بالخطأ', AT);
    const detail = getExpenseDetail(f.db, expense.id);
    expect(detail.status).toBe('cancelled');
    expect(detail.cancelReason).toBe('مسجل بالخطأ');
    expect(() => cancelExpense(f.db, f.admin, expense.id, 'مرة أخرى', AT)).toThrow('ALREADY_CANCELLED');
    expect(() => updateExpense(f.db, f.admin, expense.id, { amountCents: 1 }, AT)).toThrow('ALREADY_CANCELLED');
  });

  it('excludes cancelled expenses from the summary', () => {
    const first = add(10000);
    add(25000);
    cancelExpense(f.db, f.admin, first.id, 'خطأ', AT);
    const summary = expenseSummary(f.db, AT);
    expect(summary.total).toBe(1);
    expect(summary.cancelled).toBe(1);
    expect(summary.monthTotalCents).toBe(25000);
    expect(summary.monthCount).toBe(1);
    expect(summary.todayTotalCents).toBe(25000);
  });

  it('manages categories without hard deletes', () => {
    const category = createExpenseCategory(f.db, f.admin, 'صيانة', 'tools', AT);
    expect(listExpenseCategories(f.db).some((c) => c.id === category.id)).toBe(true);
    setExpenseCategoryActive(f.db, f.admin, category.id, false, AT);
    const found = listExpenseCategories(f.db).find((c) => c.id === category.id)!;
    expect(found.active).toBe(false);
    expect(f.db.prepare('SELECT 1 FROM expense_categories WHERE id=?').get(category.id)).toBeTruthy();
  });

  it('renames, re-icons and reorders a category with a before/after log', () => {
    const before = listExpenseCategories(f.db);
    const second = before[1]!;
    updateExpenseCategory(f.db, f.admin, second.id, { name: 'كهرباء المركز', icon: 'zap', sort: 0 }, AT);

    const after = listExpenseCategories(f.db);
    expect(after[0]).toMatchObject({ id: second.id, name: 'كهرباء المركز', icon: 'zap' });
    const log = f.db.prepare("SELECT details_json FROM logs WHERE action='expenses.category.update'").get() as { details_json: string };
    const parsed = JSON.parse(log.details_json);
    expect(parsed.before.name).toBe(second.name);
    expect(parsed.after.name).toBe('كهرباء المركز');
    // Money rows and the category itself are never deleted.
    expect(f.db.prepare('SELECT 1 FROM expense_categories WHERE id=?').get(second.id)).toBeTruthy();
  });

  it('appends new categories last and keeps the sort order stable', () => {
    const created = createExpenseCategory(f.db, f.admin, 'صيانة', 'tools', AT);
    const rows = listExpenseCategories(f.db);
    expect(rows[rows.length - 1]!.id).toBe(created.id);
    expect(created.sort).toBeGreaterThan(rows[rows.length - 2]!.sort);
  });

  it('rejects an empty or duplicate name, an unknown id and a negative sort', () => {
    const [first, second] = listExpenseCategories(f.db);
    expect(() => updateExpenseCategory(f.db, f.admin, second!.id, { name: '   ' }, AT)).toThrow('INVALID_NAME');
    expect(() => updateExpenseCategory(f.db, f.admin, second!.id, { name: first!.name }, AT)).toThrow('DUPLICATE_NAME');
    expect(() => updateExpenseCategory(f.db, f.admin, 9999, { name: 'أي شيء' }, AT)).toThrow('NOT_FOUND:category');
    expect(() => updateExpenseCategory(f.db, f.admin, second!.id, { sort: -1 }, AT)).toThrow('INVALID_SORT');
    // The failed attempts must not have changed the row.
    expect(listExpenseCategories(f.db).find((c) => c.id === second!.id)!.name).toBe(second!.name);
  });

  it('filters by month and status', () => {
    add(1000, '2025-12-31');
    add(2000, '2026-01-10');
    expect(listExpenses(f.db, { from: '2026-01-01', to: '2026-01-31' }).total).toBe(1);
    expect(listExpenses(f.db, { includeCancelled: true }).total).toBe(2);
  });
});
