import { Prisma } from "@prisma/client";

export function numberValue(value: unknown): number {
  if (value === null || value === undefined) return 0;
  const numeric = typeof value === "object" && value !== null && "toString" in value
    ? Number(String((value as { toString(): string }).toString()))
    : Number(value);
  return Number.isFinite(numeric) ? numeric : 0;
}

export function roundCurrency(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

export async function ensureCustomerWallet(
  tx: Prisma.TransactionClient,
  customerId: string,
) {
  return tx.customerWallet.upsert({
    where: { customerId },
    update: {},
    create: { customerId, balance: 0, currency: "INR" },
  });
}

export function userNameContains(value: string): Prisma.UserWhereInput {
  const words = value.trim().split(/\s+/).filter(Boolean);
  return {
    AND: words.map((word) => ({
      OR: [
        { firstName: { contains: word, mode: "insensitive" } },
        { lastName: { contains: word, mode: "insensitive" } },
      ],
    })),
  };
}

export function userSearchWhere(value: string): Prisma.UserWhereInput {
  const words = value.trim().split(/\s+/).filter(Boolean);
  return {
    OR: [
      { email: { contains: value, mode: "insensitive" } },
      { phone: { contains: value } },
      userNameContains(value),
    ],
  };
}
