// État de partie sérialisable (séparé du rendu : base d'un futur mode en ligne).
import type { SaveGame } from '../core/SaveStore';

export interface Transaction { t: number; label: string; amount: number }

export class Economy {
  cash = 350;
  bank = 1200;
  transactions: Transaction[] = [];
  constructor(private now: () => number) {}

  canPay(amount: number, account: 'cash' | 'bank' = 'cash'): boolean { return (account === 'cash' ? this.cash : this.bank) >= amount; }

  /** Paie en espèces puis complète par carte si besoin. */
  pay(amount: number, label: string): boolean {
    if (this.cash + this.bank < amount) return false;
    const fromCash = Math.min(this.cash, amount);
    this.cash -= fromCash;
    this.bank -= amount - fromCash;
    this.log(label, -amount);
    return true;
  }

  earn(amount: number, label: string, account: 'cash' | 'bank' = 'cash'): void {
    if (account === 'cash') this.cash += amount; else this.bank += amount;
    this.log(label, amount);
  }

  deposit(amount: number): boolean {
    if (amount <= 0 || amount > this.cash) return false;
    this.cash -= amount; this.bank += amount;
    this.log('Dépôt au distributeur', 0);
    return true;
  }

  withdraw(amount: number): boolean {
    if (amount <= 0 || amount > this.bank) return false;
    this.bank -= amount; this.cash += amount;
    this.log('Retrait au distributeur', 0);
    return true;
  }

  private log(label: string, amount: number): void {
    this.transactions.unshift({ t: this.now(), label, amount });
    if (this.transactions.length > 60) this.transactions.length = 60;
  }

  get total(): number { return this.cash + this.bank; }
}

export interface OwnedVehicle { id: string; model: string; color: number; x: number; z: number; heading: number; fuel: number; health: number }

export function emptySave(slot: string, mode: 'histoire' | 'libre'): SaveGame {
  return {
    version: 1, slot, mode, savedAt: Date.now(), playTime: 0,
    player: { x: 0, y: 0, z: 0, heading: 0, health: 100, outfit: 'm_casual' },
    money: { cash: mode === 'libre' ? 2500 : 350, bank: mode === 'libre' ? 20000 : 1200, transactions: [] },
    clock: { day: 0, minutes: 8 * 60 + 30 },
    missions: { completed: [], current: null, step: 0 },
    vehicles: [], stats: {}, properties: ['panier'], inventory: { sandwich: 1 }, photos: 0,
    contactsUnlocked: ['Yanis', 'Maman', 'Tonton Gaby'], messages: [],
  };
}
