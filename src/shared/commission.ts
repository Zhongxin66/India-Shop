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
    formulaLabel: '30% commission',
    percent: 30,
    rate: 0.3,
  },
  {
    id: 'pkg2',
    title: 'Package 2',
    formulaLabel: '2× 30% = 60% commission',
    percent: 60,
    rate: 0.6,
  },
  {
    id: 'pkg3',
    title: 'Package 3',
    formulaLabel: '2.5× = 70% commission',
    percent: 70,
    rate: 0.7,
  },
] as const;

export function getCommissionPackage(id: unknown): CommissionPackage | null {
  if (typeof id !== 'string') return null;
  return COMMISSION_PACKAGES.find((pkg) => pkg.id === id) ?? null;
}
