export type CommissionPackageId = 'pkg1' | 'pkg2' | 'pkg3';

export interface CommissionPackage {
  id: CommissionPackageId;
  title: string;
  formulaLabel: string;
  percent: number;
  rate: number;
}

export const COMMISSION_PACKAGES: readonly CommissionPackage[] = [
  {
    id: 'pkg1',
    title: 'Package 1',
    formulaLabel: '40% commission',
    percent: 40,
    rate: 0.4,
  },
  {
    id: 'pkg2',
    title: 'Package 2',
    formulaLabel: '50% commission',
    percent: 50,
    rate: 0.5,
  },
  {
    id: 'pkg3',
    title: 'Package 3',
    formulaLabel: '70% commission',
    percent: 70,
    rate: 0.7,
  },
] as const;

export function getCommissionPackage(id: unknown): CommissionPackage | null {
  if (typeof id !== 'string') return null;
  return COMMISSION_PACKAGES.find((pkg) => pkg.id === id) ?? null;
}
