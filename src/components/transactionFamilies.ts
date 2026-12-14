import type { BudgetGroup, MovementType, Transaction } from '../types/finance';
import { nameRefKey } from '../utils/catalogNames';
import { normalizeSearch } from '../utils/partidaSearch';
import { sortByLabel } from '../utils/sortByLabel';
import { isLegacyTransfer } from '../utils/transfers';

export interface TransactionFamily {
  key: string;
  label: string;
  type: MovementType;
}

/** Match the current container, even after a move. A stored category can be a
 * subgroup or an old name, and the same partida code exists on both sides. */
export function transactionFamilies(
  transactions: readonly Transaction[],
  groups: readonly BudgetGroup[],
  familyLabel: (group: BudgetGroup) => string,
  language: string,
) {
  const catalog = new Map<string, TransactionFamily>();
  for (const group of groups) {
    if (group.deleted) continue;
    const family = { key: nameRefKey(group), label: familyLabel(group), type: group.type };
    for (const item of group.partidas) {
      if (!item.deleted) catalog.set(nameRefKey(item), family);
    }
  }

  const receipts = new Set<string>();
  for (const tx of transactions) {
    for (const participant of tx.splitInfo?.participants ?? []) {
      if (participant.reimbursementTxId) receipts.add(participant.reimbursementTxId);
    }
  }
  const used = new Map<string, TransactionFamily>();
  const byId = new Map<string, TransactionFamily>();
  for (const tx of transactions) {
    // Bank-only entries can reuse a real partida code (e.g. transfers and insurance).
    if (tx.transfer || isLegacyTransfer(tx) || tx.reimbursement || tx.obligationSettlement || receipts.has(tx.id)) continue;
    let family = catalog.get(nameRefKey(tx));
    if (!family) {
      const key = `historical:${tx.type}:${tx.categoryName}`;
      family = used.get(key) ?? { key, label: tx.categoryName, type: tx.type };
    }
    used.set(family.key, family);
    byId.set(tx.id, family);
  }
  return { options: sortByLabel([...used.values()], f => f.label, language), byId };
}

export function matchesFamily(family: TransactionFamily | undefined, query: string): boolean {
  return !!family && normalizeSearch(family.label).includes(normalizeSearch(query));
}
