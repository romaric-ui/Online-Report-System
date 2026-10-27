'use client';
import { createContext, useContext } from 'react';

// Chantier courant, chargé une fois par src/app/chantiers/[id]/layout.jsx
export const ChantierContext = createContext({ chantier: null, recharger: () => {} });

export function useChantier() {
  return useContext(ChantierContext);
}
