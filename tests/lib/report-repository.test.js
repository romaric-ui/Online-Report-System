// Le dépôt des rapports ne doit exposer aucun tri libre : un `sort` venu de
// l'appelant était inséré tel quel dans le ORDER BY (injection SQL possible).
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../lib/database.js', () => ({ connectDB: vi.fn() }));

const { reportRepo } = await import('../../lib/repositories/report.repository.js');

describe('reportRepo', () => {
  it('ne propose plus findByUser et son tri inséré dans le SQL', () => {
    expect(reportRepo.findByUser).toBeUndefined();
  });

  it("aucune méthode n'accepte d'option de tri venue de l'appelant", () => {
    // String(constructor) rendrait toute la classe, commentaires compris : on ne lit que les méthodes
    const noms = Object.getOwnPropertyNames(Object.getPrototypeOf(reportRepo)).filter((n) => n !== 'constructor');
    for (const nom of noms) {
      expect(String(reportRepo[nom]), `${nom} accepte un tri libre`).not.toMatch(/\bsort\b/);
    }
  });
});
