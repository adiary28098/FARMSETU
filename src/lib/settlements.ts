export function calculateAvailableSettlementPaise(ledgerBalancePaise: number, reservedSettlementPaise: number): number {
  if (!Number.isSafeInteger(ledgerBalancePaise) || !Number.isSafeInteger(reservedSettlementPaise) || reservedSettlementPaise < 0) throw new RangeError("Settlement balances must be safe integer paise values");
  return Math.max(0, ledgerBalancePaise - reservedSettlementPaise);
}
