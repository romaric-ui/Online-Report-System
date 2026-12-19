import { describe, it, expect } from 'vitest';
import { erreurAvancement } from '../../lib/taches.js';

// Constat 6.1 : une tâche en cours acceptait 0 % d'avancement
describe('erreurAvancement', () => {
  it('à faire : 0 % seulement', () => {
    expect(erreurAvancement('a_faire', 0)).toBeNull();
    expect(erreurAvancement('a_faire', undefined)).toBeNull();
    expect(erreurAvancement('a_faire', 10)).toBe('Une tâche à faire reste à 0 % : choisissez le statut En cours');
  });

  it('en cours : de 1 à 99 %', () => {
    expect(erreurAvancement('en_cours', 0)).toBe('Choisissez le pourcentage d’avancement des travaux');
    expect(erreurAvancement('en_cours', null)).toBe('Choisissez le pourcentage d’avancement des travaux');
    expect(erreurAvancement('en_cours', 1)).toBeNull();
    expect(erreurAvancement('en_cours', '45')).toBeNull();
    expect(erreurAvancement('en_cours', 100)).toBe('À 100 %, choisissez le statut Terminé');
  });

  it('en attente : de 0 à 99 % ; terminé : toujours accepté (100 % imposé)', () => {
    expect(erreurAvancement('en_attente', 0)).toBeNull();
    expect(erreurAvancement('en_attente', 70)).toBeNull();
    expect(erreurAvancement('en_attente', 100)).not.toBeNull();
    expect(erreurAvancement('termine', 0)).toBeNull();
  });

  it('hors de 0 à 100 ou pas un nombre : refusé', () => {
    for (const p of [-5, 101, 'abc']) expect(erreurAvancement('en_attente', p)).toMatch(/entre 0 et 100/);
  });
});
