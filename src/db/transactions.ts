import { exec, selectObject, selectObjects, selectValue } from './index';
import type { Transaction, TransactionItem } from '../types';

export interface TransactionQueryFilter {
  startDate?: string;
  endDate?: string;
  searchQuery?: string;
}

export interface PaginatedTransactionsOptions extends TransactionQueryFilter {
  page?: number;
  pageSize?: number;
}

export interface TransactionStats {
  total: number;
  count: number;
}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

function buildTransactionWhereClause(filter?: TransactionQueryFilter): {
  whereSql: string;
  bind: (string | number)[];
} {
  const conditions: string[] = [];
  const bind: (string | number)[] = [];

  if (filter?.startDate) {
    conditions.push('t.createdAt >= ?');
    bind.push(filter.startDate);
  }

  if (filter?.endDate) {
    conditions.push('t.createdAt <= ?');
    bind.push(filter.endDate);
  }

  const trimmedSearch = filter?.searchQuery?.trim();
  if (trimmedSearch) {
    const escaped = escapeLikePattern(trimmedSearch.toLowerCase());
    conditions.push(
      `(LOWER(t.id) LIKE ? ESCAPE '\\' OR EXISTS (
        SELECT 1 FROM transaction_items ti
        WHERE ti.transactionId = t.id AND LOWER(ti.name) LIKE ? ESCAPE '\\'
      ))`
    );
    bind.push(`${escaped}%`, `%${escaped}%`);
  }

  return {
    whereSql: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '',
    bind,
  };
}

// Query transactions with optional date range, search query, and pagination
export async function queryTransactions(
  options: PaginatedTransactionsOptions = {}
): Promise<Transaction[]> {
  const { page = 1, pageSize = 20, ...filter } = options;
  const offset = Math.max(0, (page - 1) * pageSize);
  const { whereSql, bind } = buildTransactionWhereClause(filter);

  const results = await selectObjects(
    `
      SELECT t.*
      FROM transactions t
      ${whereSql}
      ORDER BY t.createdAt DESC
      LIMIT ? OFFSET ?
    `,
    [...bind, pageSize, offset]
  );

  return results as unknown as Transaction[];
}

// Get aggregate stats (total revenue and order count) for the active filter
export async function getFilteredTransactionStats(
  filter?: TransactionQueryFilter
): Promise<TransactionStats> {
  const { whereSql, bind } = buildTransactionWhereClause(filter);
  const bindParams = bind.length > 0 ? bind : undefined;

  const row = await selectObject(
    `
      SELECT COALESCE(SUM(t.total), 0) AS total, COUNT(*) AS count
      FROM transactions t
      ${whereSql}
    `,
    bindParams
  ) as { total?: number; count?: number } | undefined;

  return {
    total: Number(row?.total) || 0,
    count: Number(row?.count) || 0,
  };
}

// Get all transactions matching the active filter with their items (for CSV export)
export async function getAllFilteredTransactionsWithItems(
  filter?: TransactionQueryFilter
): Promise<(Transaction & { items: TransactionItem[] })[]> {
  const { whereSql, bind } = buildTransactionWhereClause(filter);
  const bindParams = bind.length > 0 ? bind : undefined;

  const transactions = await selectObjects(
    `
      SELECT t.*
      FROM transactions t
      ${whereSql}
      ORDER BY t.createdAt DESC
    `,
    bindParams
  ) as unknown as Transaction[];

  if (transactions.length === 0) {
    return [];
  }

  const itemRows = await selectObjects(
    `
      SELECT ti.transactionId, ti.productId, ti.name, ti.price, ti.quantity
      FROM transaction_items ti
      INNER JOIN transactions t ON t.id = ti.transactionId
      ${whereSql}
      ORDER BY ti.id ASC
    `,
    bindParams
  ) as unknown as Array<TransactionItem & { transactionId: string }>;

  const itemsByTransactionId = new Map<string, TransactionItem[]>();
  for (const row of itemRows) {
    const list = itemsByTransactionId.get(row.transactionId) || [];
    list.push({
      productId: row.productId,
      name: row.name,
      price: row.price,
      quantity: row.quantity,
    });
    itemsByTransactionId.set(row.transactionId, list);
  }

  return transactions.map((t) => ({
    ...t,
    items: itemsByTransactionId.get(t.id) || [],
  }));
}

// Create a new transaction with items (within a database transaction)
export async function createTransaction(transaction: Transaction): Promise<void> {
  await exec({ sql: 'BEGIN TRANSACTION' });

  try {
    // Insert transaction
    await exec({
      sql: `
        INSERT INTO transactions (id, total, originalTotal, discountAmount, discountLabel, createdAt)
        VALUES (?, ?, ?, ?, ?, ?)
      `,
      bind: [
        transaction.id,
        transaction.total,
        transaction.originalTotal ?? null,
        transaction.discountAmount ?? null,
        transaction.discountLabel ?? null,
        transaction.createdAt,
      ],
    });

    // Insert transaction items and update stock
    for (const item of transaction.items || []) {
      await exec({
        sql: `
          INSERT INTO transaction_items (transactionId, productId, name, price, quantity)
          VALUES (?, ?, ?, ?, ?)
        `,
        bind: [
          transaction.id,
          item.productId,
          item.name,
          item.price,
          item.quantity,
        ],
      });

      // Update product stock
      await exec({
        sql: `
          UPDATE products
          SET stock = stock - ?, updatedAt = ?
          WHERE id = ?
        `,
        bind: [item.quantity, new Date().toISOString(), item.productId],
      });
    }

    // Commit the transaction
    await exec({ sql: 'COMMIT' });
  } catch (error) {
    // Rollback on error
    try {
      await exec({ sql: 'ROLLBACK' });
    } catch (rollbackError) {
      console.error('Rollback failed:', rollbackError);
    }
    throw error;
  }
}

// Get a transaction by ID with items
export async function getTransactionById(id: string): Promise<(Transaction & { items: TransactionItem[] }) | null> {
  // Get transaction
  const transaction = await selectObject(
    'SELECT * FROM transactions WHERE id = ?',
    [id]
  ) as unknown as Transaction | undefined;

  if (!transaction) return null;

  // Get items
  const items = await selectObjects(
    'SELECT * FROM transaction_items WHERE transactionId = ?',
    [id]
  ) as unknown as TransactionItem[];

  return { ...transaction, items };
}

// Get transactions with pagination
export async function getTransactions(page: number = 1, pageSize: number = 20): Promise<Transaction[]> {
  const offset = (page - 1) * pageSize;
  const results = await selectObjects(
    `
      SELECT * FROM transactions
      ORDER BY createdAt DESC
      LIMIT ? OFFSET ?
    `,
    [pageSize, offset]
  );

  return results as unknown as Transaction[];
}

// Get today's transactions
export async function getTodayTransactions(): Promise<Transaction[]> {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayStr = today.toISOString();

  const results = await selectObjects(
    `
      SELECT * FROM transactions
      WHERE createdAt >= ?
      ORDER BY createdAt DESC
    `,
    [todayStr]
  );

  return results as unknown as Transaction[];
}

// Get today's statistics
export async function getTodayStats(): Promise<{ total: number; count: number }> {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayStr = today.toISOString();

  const total = Number(await selectValue(
    `
      SELECT COALESCE(SUM(total), 0) as total
      FROM transactions
      WHERE createdAt >= ?
    `,
    [todayStr]
  )) || 0;

  const count = Number(await selectValue(
    `
      SELECT COUNT(*) as count
      FROM transactions
      WHERE createdAt >= ?
    `,
    [todayStr]
  )) || 0;

  return { total, count };
}

// Get total transaction count
export async function getTransactionCount(): Promise<number> {
  const result = await selectValue('SELECT COUNT(*) as count FROM transactions');
  return Number(result) || 0;
}

// Delete a transaction and restore stock
export async function deleteTransaction(id: string): Promise<void> {
  await exec({ sql: 'BEGIN TRANSACTION' });

  try {
    // Get transaction items to restore stock
    const items = await selectObjects(
      'SELECT * FROM transaction_items WHERE transactionId = ?',
      [id]
    ) as unknown as TransactionItem[];

    // Restore stock for each item
    for (const item of items) {
      await exec({
        sql: `
          UPDATE products
          SET stock = stock + ?, updatedAt = ?
          WHERE id = ?
        `,
        bind: [item.quantity, new Date().toISOString(), item.productId],
      });
    }

    // Delete transaction items
    await exec({
      sql: 'DELETE FROM transaction_items WHERE transactionId = ?',
      bind: [id],
    });

    // Delete transaction
    await exec({
      sql: 'DELETE FROM transactions WHERE id = ?',
      bind: [id],
    });

    await exec({ sql: 'COMMIT' });
  } catch (error) {
    try {
      await exec({ sql: 'ROLLBACK' });
    } catch (rollbackError) {
      console.error('Rollback failed:', rollbackError);
    }
    throw error;
  }
}

// Update a transaction (delete old items and create new ones)
export async function updateTransaction(transaction: Transaction): Promise<void> {
  await exec({ sql: 'BEGIN TRANSACTION' });

  try {
    // Get old items to restore stock
    const oldItems = await selectObjects(
      'SELECT * FROM transaction_items WHERE transactionId = ?',
      [transaction.id]
    ) as unknown as TransactionItem[];

    // Restore stock for old items
    for (const item of oldItems) {
      await exec({
        sql: `
          UPDATE products
          SET stock = stock + ?, updatedAt = ?
          WHERE id = ?
        `,
        bind: [item.quantity, new Date().toISOString(), item.productId],
      });
    }

    // Delete old transaction items
    await exec({
      sql: 'DELETE FROM transaction_items WHERE transactionId = ?',
      bind: [transaction.id],
    });

    // Update transaction total, discount and timestamp
    await exec({
      sql: `
        UPDATE transactions
        SET total = ?, originalTotal = ?, discountAmount = ?, discountLabel = ?, createdAt = ?
        WHERE id = ?
      `,
      bind: [
        transaction.total,
        transaction.originalTotal ?? null,
        transaction.discountAmount ?? null,
        transaction.discountLabel ?? null,
        transaction.createdAt,
        transaction.id,
      ],
    });

    // Insert new transaction items and update stock
    for (const item of transaction.items || []) {
      await exec({
        sql: `
          INSERT INTO transaction_items (transactionId, productId, name, price, quantity)
          VALUES (?, ?, ?, ?, ?)
        `,
        bind: [
          transaction.id,
          item.productId,
          item.name,
          item.price,
          item.quantity,
        ],
      });

      // Update product stock
      await exec({
        sql: `
          UPDATE products
          SET stock = stock - ?, updatedAt = ?
          WHERE id = ?
        `,
        bind: [item.quantity, new Date().toISOString(), item.productId],
      });
    }

    await exec({ sql: 'COMMIT' });
  } catch (error) {
    try {
      await exec({ sql: 'ROLLBACK' });
    } catch (rollbackError) {
      console.error('Rollback failed:', rollbackError);
    }
    throw error;
  }
}
