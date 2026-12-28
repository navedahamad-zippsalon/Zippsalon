import { customerApi } from './customerApi';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export const customerWalletApi = {
  get: async (signal?: AbortSignal) => {
    const wallet = await customerApi.get<unknown>('/customer/wallet', undefined, signal)
    if (!isRecord(wallet)) throw new Error('The customer wallet API returned an invalid response.')
    return wallet
  },
  transactions: async (signal?: AbortSignal) => {
    const transactions = await customerApi.get<unknown>('/customer/wallet/transactions', undefined, signal)
    const rows = Array.isArray(transactions)
      ? transactions
      : isRecord(transactions) && Array.isArray(transactions.items)
        ? transactions.items
        : isRecord(transactions) && Array.isArray(transactions.data)
          ? transactions.data
          : isRecord(transactions) && Array.isArray(transactions.transactions)
            ? transactions.transactions
            : null
    if (!rows || rows.some((row) => !isRecord(row))) {
      throw new Error('The customer wallet API returned an invalid transaction list.')
    }
    return transactions
  },
};
